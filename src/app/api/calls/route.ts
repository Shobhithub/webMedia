import { NextResponse } from "next/server";
import { requireSession } from "@/lib/server/session";
import { jsonError, parseBody, safeDbMessage } from "@/lib/server/api";
import { callStartSchema } from "@/lib/validations";
import { isLiveKitConfigured, serverEnv } from "@/lib/env";
import { generateRoomName } from "@/lib/constants";

export const dynamic = "force-dynamic";

const PENDING_TIMEOUT_MS = 60_000;

/**
 * Start a call. Creates a pending call row plus invitations for every other
 * active member. Refuses (503) when LiveKit is not configured, so no call is
 * ever recorded that cannot actually connect.
 */
export async function POST(request: Request) {
  if (!isLiveKitConfigured()) {
    return jsonError(
      503,
      "Calling is not set up yet. Configure LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET (see README → LiveKit setup).",
    );
  }
  const session = await requireSession();
  if (!session.ok) return jsonError(session.status, session.message);
  const { supabase, userId } = session;

  const body = await request.json().catch(() => null);
  const parsed = parseBody(callStartSchema, body);
  if (!parsed.ok) return jsonError(400, parsed.message);
  const { conversationId, type } = parsed.data;

  // RLS: only members can read the members list of their conversation.
  const { data: members, error: mErr } = await supabase
    .from("conversation_members")
    .select("user_id")
    .eq("conversation_id", conversationId)
    .is("left_at", null);
  if (mErr) return jsonError(403, "You are not a member of this conversation.");
  if (!members || !members.some((m) => m.user_id === userId)) {
    return jsonError(403, "You are not a member of this conversation.");
  }
  const others = members.map((m) => m.user_id).filter((id) => id !== userId);
  if (others.length === 0) return jsonError(400, "There is nobody else in this conversation to call.");
  if (members.length > serverEnv.maxCallParticipants) {
    return jsonError(400, `Calls support up to ${serverEnv.maxCallParticipants} participants.`);
  }

  // Reconcile stale pending calls, then refuse if a live call already exists.
  const { data: open } = await supabase
    .from("calls")
    .select("id, status, created_at")
    .eq("conversation_id", conversationId)
    .in("status", ["pending", "active"]);
  for (const c of open ?? []) {
    if (c.status === "pending" && Date.now() - new Date(c.created_at).getTime() > PENDING_TIMEOUT_MS) {
      await supabase.rpc("end_call", { p_call_id: c.id });
    } else {
      return jsonError(409, "A call is already in progress in this conversation.", { callId: c.id });
    }
  }

  const { data: call, error: cErr } = await supabase
    .from("calls")
    .insert({
      conversation_id: conversationId,
      type,
      status: "pending",
      started_by: userId,
      room_name: generateRoomName(conversationId),
    })
    .select("id")
    .single();
  if (cErr || !call) return jsonError(400, safeDbMessage(cErr?.message));

  const { error: inviteErr } = await supabase.rpc("add_call_participants", {
    p_call_id: call.id,
    p_user_ids: others,
  });
  if (inviteErr) return jsonError(400, safeDbMessage(inviteErr.message));
  await supabase.from("call_participants").insert({ call_id: call.id, user_id: userId, status: "joined", joined_at: new Date().toISOString() });

  return NextResponse.json({ callId: call.id }, { status: 201 });
}
