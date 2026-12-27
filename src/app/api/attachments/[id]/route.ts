import { NextResponse } from "next/server";
import { requireSession } from "@/lib/server/session";
import { jsonError } from "@/lib/server/api";
import { ATTACHMENTS_BUCKET } from "@/lib/constants";

export const dynamic = "force-dynamic";
const SIGNED_URL_TTL_SECONDS = 300; // 5 minutes

/**
 * Issue a short-lived signed URL for an attachment. The attachment row is read
 * with the caller's session, so RLS (conversation membership) gates access; a
 * non-member gets 404 and learns nothing about the file. Hidden if the message
 * was deleted.
 */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) return jsonError(404, "Not found.");
  const session = await requireSession();
  if (!session.ok) return jsonError(session.status, session.message);
  const { supabase } = session;

  const { data: att } = await supabase
    .from("message_attachments")
    .select("id, storage_path, content_type, file_name, message_id")
    .eq("id", params.id)
    .maybeSingle();
  if (!att) return jsonError(404, "Not found.");

  const { data: msg } = await supabase
    .from("messages")
    .select("deleted_at")
    .eq("id", att.message_id)
    .maybeSingle();
  if (!msg || msg.deleted_at) return jsonError(404, "Not found.");

  const { data, error } = await supabase.storage
    .from(ATTACHMENTS_BUCKET)
    .createSignedUrl(att.storage_path, SIGNED_URL_TTL_SECONDS);
  if (error || !data?.signedUrl) return jsonError(500, "Could not open this file. Please try again.");

  return NextResponse.json(
    { url: data.signedUrl, expiresIn: SIGNED_URL_TTL_SECONDS, contentType: att.content_type, fileName: att.file_name },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
