"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Phone, PhoneOff, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import dynamic from "next/dynamic";
import type { CallEndKind } from "@/components/calls/call-room";
import { apiJson } from "@/lib/client/api";
import { createClient } from "@/lib/supabase/client";

interface ActiveCall {
  callId: string;
  token: string;
  serverUrl: string;
  video: boolean;
}
interface Incoming {
  callId: string;
  video: boolean;
  callerName: string;
  conversationTitle: string;
}

interface CallContextValue {
  activeCall: ActiveCall | null;
  startCall: (conversationId: string, video: boolean) => Promise<void>;
  joinCall: (callId: string, video: boolean) => Promise<void>;
  busy: boolean;
}

// LiveKit client is loaded only when a call is actually shown.
const CallRoom = dynamic(() => import("@/components/calls/call-room").then((m) => m.CallRoom), { ssr: false });

const CallContext = createContext<CallContextValue | null>(null);

export function useCalls(): CallContextValue {
  const ctx = useContext(CallContext);
  if (!ctx) throw new Error("useCalls must be used inside <CallProvider>");
  return ctx;
}

/**
 * Owns call lifecycle for the signed-in app: starting/joining calls, showing
 * incoming-call prompts from anywhere in the app (via Realtime on this user's
 * call_participants rows, filtered by RLS), and rendering the in-call screen.
 */
export function CallProvider({ userId, children }: { userId: string; children: React.ReactNode }) {
  const [activeCall, setActiveCall] = useState<ActiveCall | null>(null);
  const [incoming, setIncoming] = useState<Incoming | null>(null);
  const [busy, setBusy] = useState(false);

  const requestToken = useCallback(async (callId: string, video: boolean) => {
    const res = await apiJson<{ token: string; serverUrl: string }>(`/api/calls/${callId}/token`, { method: "POST" });
    if (!res.ok) {
      toast.error(res.error);
      return false;
    }
    setActiveCall({ callId, token: res.data.token, serverUrl: res.data.serverUrl, video });
    return true;
  }, []);

  const startCall = useCallback(async (conversationId: string, video: boolean) => {
    setBusy(true);
    try {
      const res = await apiJson<{ callId: string }>("/api/calls", {
        method: "POST",
        body: JSON.stringify({ conversationId, type: video ? "video" : "audio" }),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      await requestToken(res.data.callId, video);
    } finally {
      setBusy(false);
    }
  }, [requestToken]);

  const joinCall = useCallback(async (callId: string, video: boolean) => {
    setBusy(true);
    try {
      await requestToken(callId, video);
    } finally {
      setBusy(false);
    }
  }, [requestToken]);

  // Incoming invitations: a new call_participants row for me (RLS-filtered).
  useEffect(() => {
    const supabase = createClient();
    if (!supabase) return;
    const channel = supabase
      .channel(`incoming-calls:${userId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "call_participants", filter: `user_id=eq.${userId}` },
        async (payload) => {
          const row = payload.new as { call_id: string; status: string };
          if (row.status !== "invited") return;
          const res = await apiJson<{
            call: { id: string; type: "audio" | "video"; status: string; started_by: string; conversation_id: string };
            conversation: { type: string; name: string | null } | null;
            participants: { user_id: string; profile: { display_name: string } | null }[];
          }>(`/api/calls/${row.call_id}`);
          if (!res.ok || res.data.call.status !== "pending" || res.data.call.started_by === userId) return;
          const caller = res.data.participants.find((p) => p.user_id === res.data.call.started_by);
          setIncoming({
            callId: res.data.call.id,
            video: res.data.call.type === "video",
            callerName: caller?.profile?.display_name ?? "Someone",
            conversationTitle: res.data.conversation?.name ?? caller?.profile?.display_name ?? "a conversation",
          });
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId]);

  // Auto-dismiss ringing after 45 seconds.
  useEffect(() => {
    if (!incoming) return;
    const t = setTimeout(() => setIncoming(null), 45_000);
    return () => clearTimeout(t);
  }, [incoming]);

  async function acceptIncoming() {
    if (!incoming) return;
    const { callId, video } = incoming;
    setIncoming(null);
    setBusy(true);
    try {
      await requestToken(callId, video);
    } finally {
      setBusy(false);
    }
  }

  async function declineIncoming() {
    if (!incoming) return;
    const { callId } = incoming;
    setIncoming(null);
    await apiJson(`/api/calls/${callId}/action`, { method: "POST", body: JSON.stringify({ action: "decline" }) });
  }

  const value = useMemo(() => ({ activeCall, startCall, joinCall, busy }), [activeCall, startCall, joinCall, busy]);

  return (
    <CallContext.Provider value={value}>
      {children}
      {activeCall ? (
        <div className="fixed inset-0 z-[60] bg-zinc-950">
          <CallRoom
            key={activeCall.callId}
            callId={activeCall.callId}
            token={activeCall.token}
            serverUrl={activeCall.serverUrl}
            video={activeCall.video}
            onClose={(_kind: CallEndKind) => setActiveCall(null)}
          />
        </div>
      ) : null}
      {incoming && !activeCall ? (
        <div role="alertdialog" aria-labelledby="incoming-title" aria-describedby="incoming-desc" className="fixed bottom-4 left-1/2 z-[70] flex w-[min(92vw,380px)] -translate-x-1/2 flex-col gap-3 rounded-xl border bg-card p-4 shadow-xl">
          <div className="flex items-center gap-3">
            <div className="rounded-full bg-primary/15 p-2 text-primary">{incoming.video ? <Video aria-hidden /> : <Phone aria-hidden />}</div>
            <div className="min-w-0">
              <p id="incoming-title" className="font-semibold">Incoming {incoming.video ? "video" : "voice"} call</p>
              <p id="incoming-desc" className="truncate text-sm text-muted-foreground">{incoming.callerName} · {incoming.conversationTitle}</p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={declineIncoming}><PhoneOff /> Decline</Button>
            <Button className="flex-1" onClick={acceptIncoming} disabled={busy}><Phone /> Accept</Button>
          </div>
        </div>
      ) : null}
    </CallContext.Provider>
  );
}
