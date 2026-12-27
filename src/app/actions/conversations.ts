"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/server/session";
import { safeDbMessage } from "@/lib/server/api";
import {
  createDirectConversationSchema,
  createGroupSchema,
  memberUsernamesSchema,
  renameGroupSchema,
  removeMemberSchema,
} from "@/lib/validations";
import { firstIssue } from "@/lib/server/api";

export type Result<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

const uuid = z.string().uuid();
const ids = z.object({ conversationId: uuid });

/** Resolve usernames to profile ids using RLS-protected profiles (no email data). */
async function resolveUsernames(
  supabase: NonNullable<Awaited<ReturnType<typeof requireSession>> & { ok: true }>["supabase"],
  usernames: string[],
): Promise<Result<string[]>> {
  const unique = Array.from(new Set(usernames));
  const { data, error } = await supabase
    .from("profiles")
    .select("id, username")
    .in("username", unique);
  if (error) return { ok: false, error: "Could not look up users. Please try again." };
  const found = new Map((data ?? []).map((p) => [p.username, p.id]));
  const missing = unique.filter((u) => !found.has(u));
  if (missing.length > 0) {
    return { ok: false, error: `No user found: ${missing.map((m) => "@" + m).join(", ")}` };
  }
  return { ok: true, data: unique.map((u) => found.get(u) as string) };
}

export async function createDirectConversationAction(input: unknown): Promise<Result<string>> {
  const parsed = createDirectConversationSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const session = await requireSession();
  if (!session.ok) return { ok: false, error: session.message };
  const { supabase, userId } = session;

  const resolved = await resolveUsernames(supabase, [parsed.data.username]);
  if (!resolved.ok || !resolved.data) return { ok: false, error: resolved.ok ? "User not found." : resolved.error };
  const otherId = resolved.data[0];
  if (otherId === userId) return { ok: false, error: "You cannot start a conversation with yourself." };

  const { data, error } = await supabase.rpc("create_conversation", {
    p_type: "direct",
    p_member_ids: [userId, otherId as string],
    p_creator: userId,
  });
  if (error || !data) return { ok: false, error: safeDbMessage(error?.message) };
  revalidatePath("/chats", "layout");
  return { ok: true, data: data as string };
}

export async function createGroupAction(input: unknown): Promise<Result<string>> {
  const parsed = createGroupSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const session = await requireSession();
  if (!session.ok) return { ok: false, error: session.message };
  const { supabase, userId } = session;

  const resolved = await resolveUsernames(supabase, parsed.data.memberUsernames);
  if (!resolved.ok || !resolved.data) return { ok: false, error: resolved.ok ? "Users not found." : resolved.error };
  const memberIds = Array.from(new Set([userId, ...resolved.data]));

  const { data, error } = await supabase.rpc("create_conversation", {
    p_type: "group",
    p_name: parsed.data.name,
    p_member_ids: memberIds,
    p_creator: userId,
  });
  if (error || !data) return { ok: false, error: safeDbMessage(error?.message) };
  revalidatePath("/chats", "layout");
  return { ok: true, data: data as string };
}

export async function addGroupMembersAction(input: unknown): Promise<Result> {
  const parsed = ids.merge(memberUsernamesSchema).safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const session = await requireSession();
  if (!session.ok) return { ok: false, error: session.message };
  const { supabase } = session;

  const resolved = await resolveUsernames(supabase, parsed.data.memberUsernames);
  if (!resolved.ok || !resolved.data) return { ok: false, error: resolved.ok ? "Users not found." : resolved.error };
  const { error } = await supabase.rpc("add_conversation_members", {
    p_conversation_id: parsed.data.conversationId,
    p_user_ids: resolved.data,
  });
  if (error) return { ok: false, error: safeDbMessage(error.message) };
  revalidatePath(`/chats/${parsed.data.conversationId}`);
  return { ok: true };
}

export async function renameGroupAction(input: unknown): Promise<Result> {
  const parsed = renameGroupSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const session = await requireSession();
  if (!session.ok) return { ok: false, error: session.message };
  const { error } = await session.supabase.rpc("rename_conversation", {
    p_conversation_id: parsed.data.conversationId,
    p_name: parsed.data.name,
  });
  if (error) return { ok: false, error: safeDbMessage(error.message) };
  revalidatePath(`/chats/${parsed.data.conversationId}`);
  revalidatePath("/chats", "layout");
  return { ok: true };
}

/** Admins remove others; any member may remove themselves (leave). */
export async function removeMemberAction(input: unknown): Promise<Result> {
  const parsed = removeMemberSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const session = await requireSession();
  if (!session.ok) return { ok: false, error: session.message };
  const { error } = await session.supabase.rpc("remove_conversation_member", {
    p_conversation_id: parsed.data.conversationId,
    p_user_id: parsed.data.userId,
  });
  if (error) return { ok: false, error: safeDbMessage(error.message) };
  revalidatePath(`/chats/${parsed.data.conversationId}`);
  revalidatePath("/chats", "layout");
  return { ok: true };
}

export async function leaveGroupAction(input: unknown): Promise<Result> {
  const parsed = ids.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const session = await requireSession();
  if (!session.ok) return { ok: false, error: session.message };
  const { error } = await session.supabase.rpc("remove_conversation_member", {
    p_conversation_id: parsed.data.conversationId,
    p_user_id: session.userId,
  });
  if (error) return { ok: false, error: safeDbMessage(error.message) };
  revalidatePath("/chats", "layout");
  return { ok: true };
}

export async function markReadAction(input: unknown): Promise<Result> {
  const parsed = ids.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid conversation." };
  const session = await requireSession();
  if (!session.ok) return { ok: false, error: session.message };
  const { error } = await session.supabase.rpc("mark_conversation_read", {
    p_conversation_id: parsed.data.conversationId,
  });
  if (error) return { ok: false, error: safeDbMessage(error.message) };
  return { ok: true };
}

export interface UserSearchHit {
  id: string;
  username: string;
  display_name: string;
}

/** Search by username or display name. Never returns email addresses. */
export async function searchUsersAction(input: unknown): Promise<Result<UserSearchHit[]>> {
  const parsed = z
    .object({ query: z.string().trim().min(2, "Type at least 2 characters.").max(50) })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const session = await requireSession();
  if (!session.ok) return { ok: false, error: session.message };
  // Strip PostgREST filter syntax characters from the free-text query.
  const q = parsed.data.query.replace(/[%_,()*\\"']/g, "").toLowerCase();
  if (q.length < 2) return { ok: true, data: [] };
  const { data, error } = await session.supabase
    .from("profiles")
    .select("id, username, display_name")
    .or(`username.ilike.%${q}%,display_name.ilike.%${q}%`)
    .neq("id", session.userId)
    .limit(10);
  if (error) return { ok: false, error: "Search failed. Please try again." };
  return { ok: true, data: (data ?? []) as UserSearchHit[] };
}

