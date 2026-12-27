import { NextResponse } from "next/server";
import { receiveLiveKitWebhook, LiveKitNotConfiguredError } from "@/lib/livekit";
import { createAdminClient } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/constants";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * LiveKit → app reconciliation. The payload signature is verified before any
 * state is changed. Uses the service role because webhooks carry no user session.
 * Only call/participant status columns are updated.
 */
export async function POST(request: Request) {
  const body = await request.text();
  let event;
  try {
    event = await receiveLiveKitWebhook(body, request.headers.get("authorization"));
  } catch (e) {
    if (e instanceof LiveKitNotConfiguredError) return NextResponse.json({ error: "not configured" }, { status: 503 });
    return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  }

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "not configured" }, { status: 503 });

  const roomName = event.room?.name ?? "";
  const identity = event.participant?.identity ?? "";
  const now = new Date().toISOString();
  const { data: call } = await admin.from("calls").select("id").eq("room_name", roomName).maybeSingle();
  if (!call) return NextResponse.json({ ok: true, ignored: true });

  switch (event.event) {
    case "participant_joined":
      if (isUuid(identity)) {
        await admin.from("call_participants").update({ status: "joined", joined_at: now, left_at: null })
          .eq("call_id", call.id).eq("user_id", identity);
        await admin.from("calls").update({ status: "active" }).eq("id", call.id).eq("status", "pending");
      }
      break;
    case "participant_left":
      if (isUuid(identity)) {
        await admin.from("call_participants").update({ status: "left", left_at: now })
          .eq("call_id", call.id).eq("user_id", identity).eq("status", "joined");
      }
      break;
    case "room_finished":
      await admin.from("calls").update({ status: "ended", ended_at: now }).eq("id", call.id).in("status", ["pending", "active"]);
      await admin.from("call_participants").update({ status: "left", left_at: now }).eq("call_id", call.id).eq("status", "joined");
      await admin.from("call_participants").update({ status: "missed" }).eq("call_id", call.id).eq("status", "invited");
      break;
    default:
      break;
  }
  return NextResponse.json({ ok: true });
}
