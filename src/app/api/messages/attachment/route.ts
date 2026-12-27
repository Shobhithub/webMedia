import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/server/session";
import { jsonError, safeDbMessage } from "@/lib/server/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { publicEnv } from "@/lib/env";
import { ATTACHMENTS_BUCKET, MAX_MESSAGE_LENGTH, attachmentKind, buildStoragePath, isAllowedMimeType } from "@/lib/constants";
import { detectMimeType, resolveStoredMimeType } from "@/lib/server/file-signature";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const fieldsSchema = z.object({
  conversationId: z.string().uuid(),
  clientId: z.string().uuid(),
  content: z.string().trim().max(MAX_MESSAGE_LENGTH).default(""),
});

/**
 * Send a message with one attachment. Order of operations:
 *   1. Authenticate and validate fields (Zod).
 *   2. Enforce size and sniff the real content type from the bytes.
 *   3. Upload to the private bucket using the USER's session (Storage RLS checks
 *      conversation membership and that the path's uploader segment is the caller).
 *   4. Insert the message, then the attachment metadata (RLS checks membership).
 *   5. On any failure after upload, delete the orphaned object with the service role.
 */
export async function POST(request: Request) {
  const session = await requireSession();
  if (!session.ok) return jsonError(session.status, session.message);
  const { supabase, userId } = session;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError(400, "Upload request was malformed.");
  }
  const file = form.get("file");
  const fields = fieldsSchema.safeParse({
    conversationId: form.get("conversationId"),
    clientId: form.get("clientId"),
    content: form.get("content") ?? "",
  });
  if (!fields.success) return jsonError(400, "Invalid upload request.");
  if (!(file instanceof File)) return jsonError(400, "Choose a file to upload.");
  if (file.size === 0) return jsonError(400, "That file is empty.");
  if (file.size > publicEnv.maxUploadBytes) {
    const mb = Math.round(publicEnv.maxUploadBytes / (1024 * 1024));
    return jsonError(413, `File is too large. The limit is ${mb} MB.`);
  }

  // Sniff real type from the first bytes. The declared type is only a hint.
  const head = new Uint8Array(await file.slice(0, 4096).arrayBuffer());
  const contentType = resolveStoredMimeType(detectMimeType(head), file.type);
  if (!contentType || !isAllowedMimeType(contentType)) {
    return jsonError(415, "This file type is not allowed. Images, video, audio, PDF, and plain text/CSV are supported.");
  }

  const path = buildStoragePath(fields.data.conversationId, userId, file.name);
  const admin = createAdminClient();
  const cleanup = async () => {
    if (admin) await admin.storage.from(ATTACHMENTS_BUCKET).remove([path]);
  };

  const { error: uploadErr } = await supabase.storage
    .from(ATTACHMENTS_BUCKET)
    .upload(path, file, { contentType, upsert: false });
  if (uploadErr) {
    // Most likely a Storage policy denial (not a member) or a bucket misconfig.
    return jsonError(403, "You cannot upload to this conversation.");
  }

  const { error: msgErr } = await supabase.from("messages").insert({
    id: fields.data.clientId,
    conversation_id: fields.data.conversationId,
    sender_id: userId,
    content: fields.data.content,
  });
  if (msgErr && msgErr.code !== "23505") {
    await cleanup();
    return jsonError(400, safeDbMessage(msgErr.message));
  }
  if (msgErr && msgErr.code === "23505") {
    // Retry of an already-completed send: keep the original, drop the duplicate object.
    await cleanup();
    return NextResponse.json({ id: fields.data.clientId, duplicate: true });
  }

  const { data: attachment, error: attErr } = await supabase
    .from("message_attachments")
    .insert({
      message_id: fields.data.clientId,
      uploader_id: userId,
      file_name: file.name.slice(0, 200),
      content_type: contentType,
      size_bytes: file.size,
      storage_path: path,
    })
    .select("id, file_name, content_type, size_bytes")
    .single();
  if (attErr || !attachment) {
    if (admin) {
      await admin.from("messages").delete().eq("id", fields.data.clientId);
    }
    await cleanup();
    return jsonError(400, safeDbMessage(attErr?.message));
  }

  return NextResponse.json({
    id: fields.data.clientId,
    attachment: { ...attachment, kind: attachmentKind(contentType) },
  });
}
