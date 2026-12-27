"use client";

import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Phone, Video, Info, WifiOff, Loader2, ArrowUp, ArrowLeft } from "lucide-react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { MessageItem, type LocalMessage } from "@/components/chat/message-item";
import { Composer } from "@/components/chat/composer";
import { ConversationDetailsDialog } from "@/components/chat/conversation-details-dialog";
import { useCalls } from "@/components/calls/call-provider";
import { sendTextMessageAction, editMessageAction, deleteMessageAction } from "@/app/actions/messages";
import { markReadAction } from "@/app/actions/conversations";
import { uploadWithProgress } from "@/lib/client/api";
import { toAttachmentViews, type MemberView, type MessageView, type CallView, type ProfileLite } from "@/lib/models";
import { ALLOWED_MIME_TYPES, ATTACHMENTS_BUCKET, attachmentKind } from "@/lib/constants";
import { publicEnv } from "@/lib/env";
import { initials } from "@/lib/utils";

const PAGE = 30;
const TYPING_TTL_MS = 3000;

export interface ChatViewProps {
  conversation: { id: string; type: "direct" | "group"; name: string | null; title: string; createdAt: string };
  members: MemberView[];
  meId: string;
  meName: string;
  myRole: "member" | "admin";
  initialMessages: MessageView[];
  initialHasMore: boolean;
  recentCalls: CallView[];
  livekitReady: boolean;
}

type Conn = "connecting" | "live" | "reconnecting";

/**
 * Real-time conversation view.
 *  - Messages: Postgres changes (RLS-filtered) update the list without refresh.
 *  - Send: optimistic; the client-generated id makes retries idempotent; failures
 *    roll the message back and restore the draft with an actionable error.
 *  - Typing + presence: private Realtime channel `conv:{id}` (no database rows).
 *  - Pagination: cursor by created_at, 30 messages at a time.
 */
export function ChatView(props: ChatViewProps) {
  const { conversation, members: initialMembers, meId, meName, myRole, initialMessages, initialHasMore, recentCalls, livekitReady } = props;
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { startCall, busy } = useCalls();

  const [messages, setMessages] = useState<LocalMessage[]>(initialMessages);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [members, setMembers] = useState<MemberView[]>(initialMembers);
  const [draft, setDraft] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [typing, setTyping] = useState<Record<string, { name: string; until: number }>>({});
  const [online, setOnline] = useState<Set<string>>(new Set());
  const [conn, setConn] = useState<Conn>("connecting");
  const [offline, setOffline] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);

  const listRef = useRef<HTMLDivElement>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const lastTypingSent = useRef(0);
  const lastMarked = useRef<string | null>(null);
  const profilesRef = useRef(new Map<string, ProfileLite>());
  const membersRef = useRef(members);
  membersRef.current = members;

  useEffect(() => {
    for (const m of initialMembers) profilesRef.current.set(m.id, m);
  }, [initialMembers]);

  const otherMembers = members.filter((m) => m.id !== meId);
  const directOther = conversation.type === "direct" ? otherMembers[0] ?? null : null;

  const scrollToBottom = useCallback(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  // Initial scroll to newest message.
  useEffect(() => {
    scrollToBottom();
  }, [scrollToBottom]);

  // Keep the view pinned to the bottom when new messages arrive near the bottom.
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 160;
    if (nearBottom) scrollToBottom();
  }, [messages.length, scrollToBottom]);

  const markRead = useCallback(async () => {
    if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
    const last = messagesRef.current[messagesRef.current.length - 1];
    if (!last || last.sender_id === meId || last.local || last.id === lastMarked.current) return;
    lastMarked.current = last.id;
    await markReadAction({ conversationId: conversation.id });
  }, [conversation.id, meId]);

  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  useEffect(() => {
    void markRead();
  }, [messages, markRead]);

  useEffect(() => {
    const onVis = () => void markRead();
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [markRead]);

  // Online/offline browser state.
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  // Realtime: messages, attachments, membership, presence, typing.
  useEffect(() => {
    if (!supabase) return;
    const convId = conversation.id;

    async function ensureProfile(id: string): Promise<ProfileLite | null> {
      const cached = profilesRef.current.get(id);
      if (cached) return cached;
      const { data } = await supabase!.from("profiles").select("id, username, display_name, avatar_url").eq("id", id).maybeSingle();
      if (data) profilesRef.current.set(id, data);
      return data ?? null;
    }

    const channel = supabase.channel(`conv:${convId}`, {
      config: { private: true, presence: { key: meId }, broadcast: { self: false } },
    });
    channelRef.current = channel;

    channel
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${convId}` }, async (payload) => {
        const row = payload.new as { id: string; sender_id: string; content: string; created_at: string; edited_at: string | null; deleted_at: string | null };
        const sender = await ensureProfile(row.sender_id);
        const { data: full } = await supabase.from("messages").select("message_attachments(id, file_name, content_type, size_bytes, width, height)").eq("id", row.id).maybeSingle();
        const incoming: LocalMessage = {
          id: row.id,
          conversation_id: convId,
          sender_id: row.sender_id,
          content: row.content,
          created_at: row.created_at,
          edited_at: row.edited_at,
          deleted_at: row.deleted_at,
          sender,
          attachments: toAttachmentViews(full?.message_attachments),
        };
        setMessages((prev) => {
          const idx = prev.findIndex((m) => m.id === row.id);
          if (idx >= 0) {
            const copy = prev.slice();
            copy[idx] = { ...incoming, attachments: incoming.attachments.length ? incoming.attachments : prev[idx]!.attachments };
            return copy;
          }
          return [...prev, incoming];
        });
        setTyping((t) => {
          if (!t[row.sender_id]) return t;
          const { [row.sender_id]: _gone, ...rest } = t;
          return rest;
        });
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages", filter: `conversation_id=eq.${convId}` }, (payload) => {
        const row = payload.new as { id: string; content: string; edited_at: string | null; deleted_at: string | null };
        setMessages((prev) =>
          prev.map((m) => (m.id === row.id ? { ...m, content: row.content, edited_at: row.edited_at, deleted_at: row.deleted_at } : m)),
        );
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "message_attachments" }, async (payload) => {
        const row = payload.new as { id: string; message_id: string };
        const { data } = await supabase
          .from("message_attachments")
          .select("id, file_name, content_type, size_bytes, width, height, message_id")
          .eq("id", row.id)
          .maybeSingle();
        if (!data) return;
        const att = toAttachmentViews([data])[0];
        if (!att) return;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === data.message_id && !m.attachments.some((a) => a.id === att.id)
              ? { ...m, attachments: [...m.attachments, att] }
              : m,
          ),
        );
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "conversation_members", filter: `conversation_id=eq.${convId}` }, (payload) => {
        if (payload.eventType === "UPDATE") {
          const row = payload.new as { user_id: string; last_read_at: string | null; left_at: string | null; role: "member" | "admin" };
          if (row.left_at) {
            router.refresh();
            return;
          }
          setMembers((prev) => prev.map((m) => (m.id === row.user_id ? { ...m, last_read_at: row.last_read_at, role: row.role } : m)));
        } else {
          // Membership added or removed: refresh server data (members + permissions).
          router.refresh();
        }
      })
      .on("presence", { event: "sync" }, () => {
        setOnline(new Set(Object.keys(channel.presenceState())));
      })
      .on("broadcast", { event: "typing" }, ({ payload }: { payload: { user_id: string; name: string } }) => {
        if (payload.user_id === meId) return;
        setTyping((t) => ({ ...t, [payload.user_id]: { name: payload.name, until: Date.now() + TYPING_TTL_MS } }));
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          setConn("live");
          await channel.track({ user_id: meId, name: meName, online_at: new Date().toISOString() });
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          setConn("reconnecting");
        }
      });

    const tick = setInterval(() => {
      const now = Date.now();
      setTyping((t) => {
        const keys = Object.keys(t).filter((k) => (t[k]?.until ?? 0) < now);
        if (keys.length === 0) return t;
        const copy = { ...t };
        for (const k of keys) delete copy[k];
        return copy;
      });
    }, 1000);

    return () => {
      clearInterval(tick);
      channelRef.current = null;
      void supabase.removeChannel(channel);
    };
    // Re-subscribe only when the conversation changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversation.id, meId, supabase]);

  function notifyTyping() {
    const now = Date.now();
    if (now - lastTypingSent.current < 2000) return;
    lastTypingSent.current = now;
    void channelRef.current?.send({ type: "broadcast", event: "typing", payload: { user_id: meId, name: meName } });
  }

  async function loadOlder() {
    if (!supabase || loadingOlder || !hasMore || messages.length === 0) return;
    const cursor = messages[0]!.created_at;
    const el = listRef.current;
    const prevHeight = el?.scrollHeight ?? 0;
    setLoadingOlder(true);
    const { data, error } = await supabase
      .from("messages")
      .select("id, conversation_id, sender_id, content, created_at, edited_at, deleted_at, message_attachments(id, file_name, content_type, size_bytes, width, height)")
      .eq("conversation_id", conversation.id)
      .lt("created_at", cursor)
      .order("created_at", { ascending: false })
      .limit(PAGE + 1);
    setLoadingOlder(false);
    if (error) {
      toast.error("Could not load older messages. Please try again.");
      return;
    }
    const rows = data ?? [];
    setHasMore(rows.length > PAGE);
    const page = rows.slice(0, PAGE).reverse();
    for (const r of page) await ensureProfileLoaded(r.sender_id);
    const mapped: LocalMessage[] = page.map((r) => ({
      id: r.id,
      conversation_id: r.conversation_id,
      sender_id: r.sender_id,
      content: r.content,
      created_at: r.created_at,
      edited_at: r.edited_at,
      deleted_at: r.deleted_at,
      sender: profilesRef.current.get(r.sender_id) ?? null,
      attachments: toAttachmentViews(r.message_attachments),
    }));
    setMessages((prev) => [...mapped, ...prev.filter((m) => !mapped.some((x) => x.id === m.id))]);
    requestAnimationFrame(() => {
      if (el) el.scrollTop += el.scrollHeight - prevHeight;
    });
  }

  async function ensureProfileLoaded(id: string) {
    if (profilesRef.current.has(id) || !supabase) return;
    const { data } = await supabase.from("profiles").select("id, username, display_name, avatar_url").eq("id", id).maybeSingle();
    if (data) profilesRef.current.set(id, data);
  }

  async function sendText() {
    if (file) return sendFile();
    const text = draft.trim();
    if (!text) return;
    const clientId = crypto.randomUUID();
    const me = profilesRef.current.get(meId) ?? null;
    setMessages((prev) => [
      ...prev,
      {
        id: clientId,
        conversation_id: conversation.id,
        sender_id: meId,
        content: text,
        created_at: new Date().toISOString(),
        edited_at: null,
        deleted_at: null,
        sender: me,
        attachments: [],
        local: { status: "sending" },
      },
    ]);
    setDraft("");
    setComposerError(null);
    let ok = false;
    let error = "";
    try {
      const res = await sendTextMessageAction({ conversationId: conversation.id, clientId, content: text });
      ok = res.ok;
      if (!res.ok) error = res.error;
    } catch {
      error = "Network error.";
    }
    if (!ok) {
      // Roll back: remove the optimistic message and restore the draft.
      setMessages((prev) => prev.filter((m) => m.id !== clientId));
      setDraft((d) => (d ? d : text));
      setComposerError(`Message not sent. ${error} Your text was restored; try again.`);
      return;
    }
    setMessages((prev) => prev.map((m) => (m.id === clientId && m.local?.status === "sending" ? { ...m, local: undefined } : m)));
  }

  async function sendFile() {
    const f = file;
    if (!f) return;
    if (f.size > publicEnv.maxUploadBytes) {
      setComposerError(`That file is larger than ${Math.round(publicEnv.maxUploadBytes / (1024 * 1024))} MB.`);
      return;
    }
    if (f.type && !(ALLOWED_MIME_TYPES as readonly string[]).includes(f.type.split(";")[0] ?? "") && f.type !== "text/csv") {
      // Server re-checks by content; this is an early hint only.
      setComposerError("This file type is not supported. Images, video, audio, PDF and plain text/CSV are allowed.");
      return;
    }
    const text = draft.trim();
    const clientId = crypto.randomUUID();
    const kind = attachmentKind(f.type);
    const previewUrl = kind === "image" || kind === "video" || kind === "audio" ? URL.createObjectURL(f) : undefined;
    const me = profilesRef.current.get(meId) ?? null;
    setMessages((prev) => [
      ...prev,
      {
        id: clientId,
        conversation_id: conversation.id,
        sender_id: meId,
        content: text,
        created_at: new Date().toISOString(),
        edited_at: null,
        deleted_at: null,
        sender: me,
        attachments: [{ id: `local-${clientId}`, file_name: f.name, content_type: f.type || "application/octet-stream", size_bytes: f.size, kind, width: null, height: null }],
        local: { status: "sending", progress: 0, previewUrl },
      },
    ]);
    setDraft("");
    setFile(null);
    setComposerError(null);

    const form = new FormData();
    form.set("conversationId", conversation.id);
    form.set("clientId", clientId);
    form.set("content", text);
    form.set("file", f, f.name);
    const res = await uploadWithProgress<{ attachment?: { id: string; file_name: string; content_type: string; size_bytes: number; kind: "image" | "video" | "audio" | "file" } }>(
      "/api/messages/attachment",
      form,
      (p) => setMessages((prev) => prev.map((m) => (m.id === clientId && m.local ? { ...m, local: { ...m.local, progress: p } } : m))),
    );
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (!res.ok) {
      setMessages((prev) => prev.filter((m) => m.id !== clientId));
      setDraft((d) => (d ? d : text));
      setFile(f);
      setComposerError(`Upload failed. ${res.error} Your file is still selected; try again.`);
      return;
    }
    const a = res.data.attachment;
    setMessages((prev) =>
      prev.map((m) =>
        m.id === clientId
          ? {
              ...m,
              local: undefined,
              attachments: a
                ? [{ id: a.id, file_name: a.file_name, content_type: a.content_type, size_bytes: Number(a.size_bytes), kind: attachmentKind(a.content_type), width: null, height: null }]
                : m.attachments,
            }
          : m,
      ),
    );
  }

  async function editMessage(id: string, content: string): Promise<boolean> {
    const res = await editMessageAction({ messageId: id, content });
    if (!res.ok) {
      toast.error(res.error);
      return false;
    }
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, content, edited_at: new Date().toISOString() } : m)));
    return true;
  }

  async function deleteMessage(id: string) {
    if (!window.confirm("Delete this message for everyone? This cannot be undone.")) return;
    const res = await deleteMessageAction({ messageId: id });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, content: "", deleted_at: new Date().toISOString(), attachments: [] } : m)));
  }

  async function loadMoreIfTop() {
    const el = listRef.current;
    if (el && el.scrollTop < 80) await loadOlder();
  }

  // Read receipts: index of my last confirmed message.
  const lastMineIdx = (() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i]!;
      if (m.sender_id === meId && !m.local && !m.deleted_at) return i;
    }
    return -1;
  })();
  function seenLabel(m: LocalMessage, idx: number): string | null {
    if (idx !== lastMineIdx) return null;
    const t = Date.parse(m.created_at);
    const readers = otherMembers.filter((o) => o.last_read_at && Date.parse(o.last_read_at) >= t);
    if (readers.length === 0) return null;
    if (conversation.type === "direct") return "Seen";
    return `Seen by ${readers.length}`;
  }

  const typingNames = Object.values(typing).map((t) => t.name);
  const presenceLabel =
    conversation.type === "direct"
      ? directOther
        ? online.has(directOther.id) ? "Online" : "Offline"
        : ""
      : `${members.length} members`;

  const canCall = !busy;
  const isOnline = directOther ? online.has(directOther.id) : false;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-center gap-3 bg-wa-panel px-3 py-2.5 sm:px-4">
        <Link href="/chats" className="rounded-md p-2 hover:bg-accent md:hidden" aria-label="Back to conversations">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold" aria-hidden>
          {initials(conversation.title) || "#"}
          {directOther && isOnline ? <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-background bg-emerald-500" /> : null}
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-semibold" title={conversation.title}>{conversation.title}</h1>
          <p className="truncate text-xs text-muted-foreground" aria-live="polite">
            {presenceLabel}
            {conn === "reconnecting" ? " · Reconnecting…" : conn === "connecting" ? " · Connecting…" : ""}
          </p>
        </div>
        <Button variant="ghost" size="icon" disabled={!canCall} onClick={() => (livekitReady ? startCall(conversation.id, false) : toast.error("Calls are not set up. See README → LiveKit setup."))} aria-label="Start voice call" title={livekitReady ? "Voice call" : "Calls need LiveKit setup"}>
          <Phone />
        </Button>
        <Button variant="ghost" size="icon" disabled={!canCall} onClick={() => (livekitReady ? startCall(conversation.id, true) : toast.error("Calls are not set up. See README → LiveKit setup."))} aria-label="Start video call" title={livekitReady ? "Video call" : "Calls need LiveKit setup"}>
          <Video />
        </Button>
        <Button variant="ghost" size="icon" onClick={() => setDetailsOpen(true)} aria-label="Conversation details">
          <Info />
        </Button>
      </header>

      {offline ? (
        <div role="status" className="flex items-center gap-2 bg-amber-500/15 px-4 py-2 text-sm">
          <WifiOff className="h-4 w-4" aria-hidden /> You are offline. Messages will send when you reconnect.
        </div>
      ) : conn === "reconnecting" ? (
        <div role="status" className="flex items-center gap-2 bg-amber-500/15 px-4 py-2 text-sm">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Reconnecting to live updates…
        </div>
      ) : null}

      <div ref={listRef} onScroll={loadMoreIfTop} className="min-h-0 flex-1 overflow-y-auto bg-wa-wallpaper bg-[radial-gradient(hsl(var(--muted-foreground)/0.07)_1px,transparent_1px)] [background-size:18px_18px] px-3 py-4 sm:px-8" tabIndex={-1}>
        {hasMore ? (
          <div className="mb-4 flex justify-center">
            <Button variant="outline" size="sm" onClick={loadOlder} disabled={loadingOlder}>
              {loadingOlder ? <Loader2 className="animate-spin" /> : <ArrowUp />} {loadingOlder ? "Loading…" : "Load older messages"}
            </Button>
          </div>
        ) : null}
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-sm text-muted-foreground">
            <p className="font-medium text-foreground">No messages yet</p>
            <p>Say hello to start the conversation.</p>
          </div>
        ) : (
          <ol className="flex flex-col gap-1" aria-label="Messages">
            {messages.map((m, i) => {
              const prev = messages[i - 1];
              const showSender = !prev || prev.sender_id !== m.sender_id || conversation.type === "group";
              const gap = showSender ? "mt-2" : "";
              return (
                <MessageItem
                  key={m.id}
                  className={gap}
                  message={m}
                  mine={m.sender_id === meId}
                  showSender={showSender}
                  seen={seenLabel(m, i)}
                  onEdit={editMessage}
                  onDelete={deleteMessage}
                />
              );
            })}
          </ol>
        )}
      </div>

      <div className="h-6 px-4 text-xs text-muted-foreground" aria-live="polite">
        {typingNames.length > 0 ? `${typingNames.slice(0, 2).join(", ")} ${typingNames.length > 1 ? "are" : "is"} typing…` : ""}
      </div>

      <Composer
        value={draft}
        onChange={setDraft}
        file={file}
        onFile={(f) => {
          setComposerError(null);
          setFile(f);
        }}
        onSend={sendText}
        onTyping={notifyTyping}
        disabled={offline}
        acceptTypes={ALLOWED_MIME_TYPES.join(",")}
        maxBytes={publicEnv.maxUploadBytes}
        error={composerError}
      />

      <ConversationDetailsDialog
        open={detailsOpen}
        onOpenChange={setDetailsOpen}
        conversationId={conversation.id}
        type={conversation.type}
        title={conversation.title}
        members={members}
        meId={meId}
        myRole={myRole}
        recentCalls={recentCalls}
        createdAt={conversation.createdAt}
      />
    </div>
  );
}
