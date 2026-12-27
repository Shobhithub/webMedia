import { NextResponse } from "next/server";
import { requireSession } from "@/lib/server/session";
import { jsonError } from "@/lib/server/api";
import { createRoomToken, LiveKitNotConfiguredError, CALL_TOKEN_TTL_SECONDS } from "@/lib/livekit";
import { isLiveKitConfigured, serverEnv } from "@/lib/env";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Issue a short-lived LiveKit token for ONE room.
 * - identity comes from the server session, never from the request body
 * - the caller must be a member and a participant of this call (RLS + explicit check)
 * - declined / missed participants and ended calls are refused
 * - the participant cap is enforced before issuing
 * The LiveKit API secret never leaves the server.
 */
export async function POST(_req: Request, { params }: { params: { id: string } }) {
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) return jsonError(404, "Call not found.");
  if (!isLiveKitConfigured()) {
    return jsonError(503, "Calling is not set up yet. Configure LiveKit credentials (see README → LiveKit setup).");
  }
  const session = await requireSession();
  if (!session.ok) return jsonError(session.status, session.message);
  const { supabase, userId } = session;

  const { data: call } = await supabase
    .from("calls")
    .select("id, room_name, status, type")
    .eq("id", params.id)
    .maybeSingle();
  if (!call) return jsonError(404, "Call not found.");
  if (call.status !== "pending" && call.status !== "active") {
    return jsonError(410, "This call has already ended.");
  }

  const { data: parts } = await supabase
    .from("call_participants")
    .select("user_id, status")
    .eq("call_id", call.id);
  const me = (parts ?? []).find((p) => p.user_id === userId);
  if (!me || me.status === "declined" || me.status === "missed") {
    return jsonError(403, "You are not invited to this call.");
  }
  const joinedOthers = (parts ?? []).filter((p) => p.status === "joined" && p.user_id !== userId).length;
  if (joinedOthers + 1 > serverEnv.maxCallParticipants) {
    return jsonError(409, `This call is full (${serverEnv.maxCallParticipants} participants max).`);
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("id", userId)
    .maybeSingle();

  try {
    const token = await createRoomToken({
      roomName: call.room_name,
      identity: userId,
      displayName: profile?.display_name ?? "Member",
      canPublish: true,
    });
    await supabase
      .from("call_participants")
      .update({ status: "joined", joined_at: new Date().toISOString(), left_at: null })
      .eq("call_id", call.id)
      .eq("user_id", userId);
    await supabase.from("calls").update({ status: "active" }).eq("id", call.id).eq("status", "pending");
    return NextResponse.json(
      { token, serverUrl: serverUrlFor(), expiresIn: CALL_TOKEN_TTL_SECONDS, callType: call.type },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    if (e instanceof LiveKitNotConfiguredError) return jsonError(503, e.message);
    return jsonError(502, "The call service is unavailable right now. Please try again.");
  }
}

/** Public LiveKit WebSocket URL (not a secret). */
function serverUrlFor(): string {
  return serverEnv.livekitUrl;
}
