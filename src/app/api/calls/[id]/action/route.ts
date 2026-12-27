import { NextResponse } from "next/server";
import { requireSession } from "@/lib/server/session";
import { jsonError, parseBody, safeDbMessage } from "@/lib/server/api";
import { callActionSchema } from "@/lib/validations";
import { deleteLiveKitRoom, LiveKitNotConfiguredError } from "@/lib/livekit";
import { isLiveKitConfigured } from "@/lib/env";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Non-token call actions on the caller's OWN participation:
 *  - decline: mark me declined; if nobody else is left invited/joined, the call is missed.
 *  - leave:   mark me left (webhook also reconciles this).
 *  - end:     any member ends the call for everyone (membership enforced in the DB function).
 */
export async function POST(request: Request, { params }: { params: { id: string } }) {
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) return jsonError(404, "Call not found.");
  const session = await requireSession();
  if (!session.ok) return jsonError(session.status, session.message);
  const { supabase, userId } = session;

  const body = await request.json().catch(() => null);
  const parsed = parseBody(callActionSchema.pick({ action: true }), body);
  if (!parsed.ok) return jsonError(400, parsed.message);
  const callId = params.id;
  const now = new Date().toISOString();

  if (parsed.data.action === "decline") {
    const { error } = await supabase
      .from("call_participants")
      .update({ status: "declined", left_at: now })
      .eq("call_id", callId)
      .eq("user_id", userId)
      .eq("status", "invited");
    if (error) return jsonError(400, safeDbMessage(error.message));
    const { data: rest } = await supabase
      .from("call_participants")
      .select("status")
      .eq("call_id", callId)
      .in("status", ["invited", "joined"]);
    if (!rest || rest.length === 0) {
      await supabase.from("calls").update({ status: "missed", ended_at: now }).eq("id", callId).eq("status", "pending");
      await supabase.from("call_participants").update({ status: "missed" }).eq("call_id", callId).eq("status", "invited");
    }
    return NextResponse.json({ ok: true });
  }

  if (parsed.data.action === "leave") {
    const { error } = await supabase
      .from("call_participants")
      .update({ status: "left", left_at: now })
      .eq("call_id", callId)
      .eq("user_id", userId)
      .eq("status", "joined");
    if (error) return jsonError(400, safeDbMessage(error.message));
    return NextResponse.json({ ok: true });
  }

  // end
  const { data: call } = await supabase.from("calls").select("room_name").eq("id", callId).maybeSingle();
  if (!call) return jsonError(404, "Call not found.");
  const { error } = await supabase.rpc("end_call", { p_call_id: callId });
  if (error) return jsonError(403, safeDbMessage(error.message));
  if (isLiveKitConfigured()) {
    try {
      await deleteLiveKitRoom(call.room_name);
    } catch (e) {
      if (!(e instanceof LiveKitNotConfiguredError)) {
        // Room may already be gone; the DB state is already ended. Do not log secrets.
        console.warn("LiveKit deleteRoom failed (call already marked ended in DB).");
      }
    }
  }
  return NextResponse.json({ ok: true });
}
