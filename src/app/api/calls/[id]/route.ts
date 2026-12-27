import { NextResponse } from "next/server";
import { requireSession } from "@/lib/server/session";
import { jsonError } from "@/lib/server/api";

export const dynamic = "force-dynamic";

/** Call details visible to conversation members only (RLS-enforced). */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) return jsonError(404, "Call not found.");
  const session = await requireSession();
  if (!session.ok) return jsonError(session.status, session.message);
  const { supabase } = session;

  const { data: call } = await supabase
    .from("calls")
    .select("id, conversation_id, type, status, started_by, created_at, ended_at")
    .eq("id", params.id)
    .maybeSingle();
  if (!call) return jsonError(404, "Call not found.");

  const { data: parts } = await supabase
    .from("call_participants")
    .select("user_id, status, joined_at, left_at")
    .eq("call_id", call.id);
  const ids = (parts ?? []).map((p) => p.user_id);
  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, username, display_name")
    .in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
  const byId = new Map((profiles ?? []).map((p) => [p.id, p]));
  const { data: conv } = await supabase
    .from("conversations")
    .select("type, name")
    .eq("id", call.conversation_id)
    .maybeSingle();

  return NextResponse.json({
    call,
    conversation: conv ?? null,
    participants: (parts ?? []).map((p) => ({ ...p, profile: byId.get(p.user_id) ?? null })),
    viewerId: session.userId,
  });
}
