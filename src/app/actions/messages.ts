"use server";

import { z } from "zod";
import { requireSession } from "@/lib/server/session";
import { safeDbMessage, firstIssue } from "@/lib/server/api";
import { sendMessageSchema, editMessageSchema, deleteMessageSchema } from "@/lib/validations";
import type { Result } from "@/app/actions/conversations";

/**
 * Send a text message. The client supplies `clientId` (a UUID it generated) and
 * uses it as the message id. A retried send with the same id hits the primary
 * key constraint and is reported as success, so retries never duplicate.
 */
export async function sendTextMessageAction(input: unknown): Promise<Result<{ id: string }>> {
  const parsed = sendMessageSchema
    .extend({ clientId: z.string().uuid("Invalid message id.") })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const session = await requireSession();
  if (!session.ok) return { ok: false, error: session.message };
  const { supabase, userId } = session;

  const { error } = await supabase.from("messages").insert({
    id: parsed.data.clientId,
    conversation_id: parsed.data.conversationId,
    sender_id: userId,
    content: parsed.data.content,
  });
  if (error) {
    if (error.code === "23505") return { ok: true, data: { id: parsed.data.clientId } };
    return { ok: false, error: safeDbMessage(error.message) };
  }
  return { ok: true, data: { id: parsed.data.clientId } };
}

/** Edit own message. RLS (messages_update_own) restricts this to the sender. */
export async function editMessageAction(input: unknown): Promise<Result> {
  const parsed = editMessageSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const session = await requireSession();
  if (!session.ok) return { ok: false, error: session.message };
  const { data, error } = await session.supabase
    .from("messages")
    .update({ content: parsed.data.content, edited_at: new Date().toISOString() })
    .eq("id", parsed.data.messageId)
    .eq("sender_id", session.userId)
    .is("deleted_at", null)
    .select("id");
  if (error) return { ok: false, error: safeDbMessage(error.message) };
  if (!data || data.length === 0) return { ok: false, error: "You can only edit your own messages." };
  return { ok: true };
}

/** Soft-delete own message: content is cleared, deleted_at is set. */
export async function deleteMessageAction(input: unknown): Promise<Result> {
  const parsed = deleteMessageSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const session = await requireSession();
  if (!session.ok) return { ok: false, error: session.message };
  const { data, error } = await session.supabase
    .from("messages")
    .update({ content: "", deleted_at: new Date().toISOString() })
    .eq("id", parsed.data.messageId)
    .eq("sender_id", session.userId)
    .select("id");
  if (error) return { ok: false, error: safeDbMessage(error.message) };
  if (!data || data.length === 0) return { ok: false, error: "You can only delete your own messages." };
  return { ok: true };
}
