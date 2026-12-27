import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import {
  deriveConversationTitle,
  type ConversationSummary,
  type MemberView,
  type MessageView,
  type AttachmentView,
  type CallView,
  toAttachmentViews,
} from "@/lib/models";

type Db = SupabaseClient<Database>;

/** Conversations the caller belongs to, most recent activity first. RLS scopes every query. */
export async function listConversationsForUser(
  supabase: Db,
  userId: string,
): Promise<ConversationSummary[]> {
  const { data: memberships } = await supabase
    .from("conversation_members")
    .select("conversation_id, role, last_read_at")
    .eq("user_id", userId)
    .is("left_at", null);
  const ids = (memberships ?? []).map((m) => m.conversation_id);
  if (ids.length === 0) return [];

  const [{ data: convs }, { data: allMembers }, { data: lasts }, { data: unread }] = await Promise.all([
    supabase.from("conversations").select("id, type, name, updated_at").in("id", ids),
    supabase
      .from("conversation_members")
      .select("conversation_id, user_id, role, last_read_at")
      .in("conversation_id", ids)
      .is("left_at", null),
    supabase.rpc("conversation_last_messages", { p_conversation_ids: ids }),
    supabase.rpc("unread_counts"),
  ]);

  const memberUserIds = Array.from(new Set((allMembers ?? []).map((m) => m.user_id)));
  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, username, display_name, avatar_url")
    .in("id", memberUserIds.length ? memberUserIds : [userId]);
  const profileById = new Map((profiles ?? []).map((p) => [p.id, p]));
  const lastBy = new Map((lasts ?? []).map((l) => [l.conversation_id, l]));
  const unreadBy = new Map((unread ?? []).map((u) => [u.conversation_id, Number(u.unread)]));
  const roleBy = new Map((memberships ?? []).map((m) => [m.conversation_id, m.role]));

  const out: ConversationSummary[] = [];
  for (const c of convs ?? []) {
    const members: MemberView[] = (allMembers ?? [])
      .filter((m) => m.conversation_id === c.id)
      .map((m) => {
        const p = profileById.get(m.user_id);
        return {
          id: m.user_id,
          username: p?.username ?? "unknown",
          display_name: p?.display_name ?? "Unknown",
          avatar_url: p?.avatar_url ?? null,
          role: m.role,
          last_read_at: m.last_read_at,
        };
      });
    const title = deriveConversationTitle(
      c.type,
      c.name,
      members.map((m) => ({ id: m.id, display_name: m.display_name, avatar_url: m.avatar_url })),
      userId,
    );
    const last = lastBy.get(c.id);
    out.push({
      id: c.id,
      type: c.type,
      isGroup: c.type === "group",
      title: title.title,
      avatarUrl: title.avatarUrl,
      otherUserId: title.otherUserId,
      members,
      lastMessage: last
        ? {
            id: last.id,
            content: last.content,
            sender_id: last.sender_id,
            created_at: last.created_at,
            deleted_at: last.deleted_at,
          }
        : null,
      lastActivity: last?.created_at ?? c.updated_at,
      unreadCount: unreadBy.get(c.id) ?? 0,
      myRole: roleBy.get(c.id) ?? null,
    });
  }
  out.sort((a, b) => (a.lastActivity < b.lastActivity ? 1 : -1));
  return out;
}

export async function loadConversationDetail(supabase: Db, conversationId: string, userId: string) {
  const { data: conv } = await supabase
    .from("conversations")
    .select("id, type, name, created_by, created_at")
    .eq("id", conversationId)
    .maybeSingle();
  if (!conv) return null;
  const { data: mem } = await supabase
    .from("conversation_members")
    .select("user_id, role, last_read_at")
    .eq("conversation_id", conversationId)
    .is("left_at", null);
  const ids = (mem ?? []).map((m) => m.user_id);
  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, username, display_name, avatar_url")
    .in("id", ids.length ? ids : [userId]);
  const pById = new Map((profiles ?? []).map((p) => [p.id, p]));
  const members: MemberView[] = (mem ?? []).map((m) => {
    const p = pById.get(m.user_id);
    return {
      id: m.user_id,
      username: p?.username ?? "unknown",
      display_name: p?.display_name ?? "Unknown",
      avatar_url: p?.avatar_url ?? null,
      role: m.role,
      last_read_at: m.last_read_at,
    };
  });
  const me = members.find((m) => m.id === userId);
  if (!me) return null;
  return { conversation: conv, members, me };
}

export const MESSAGE_PAGE_SIZE = 30;

/** Newest-first page of messages, optionally older than a cursor (created_at). */
export async function loadMessagePage(
  supabase: Db,
  conversationId: string,
  before: string | null,
): Promise<{ messages: MessageView[]; hasMore: boolean }> {
  let q = supabase
    .from("messages")
    .select("id, conversation_id, sender_id, content, created_at, edited_at, deleted_at, message_attachments(id, file_name, content_type, size_bytes, width, height)")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(MESSAGE_PAGE_SIZE + 1);
  if (before) q = q.lt("created_at", before);
  const { data } = await q;
  const rows = data ?? [];
  const hasMore = rows.length > MESSAGE_PAGE_SIZE;
  const page = rows.slice(0, MESSAGE_PAGE_SIZE);
  const senders = Array.from(new Set(page.map((r) => r.sender_id)));
  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, username, display_name, avatar_url")
    .in("id", senders.length ? senders : ["00000000-0000-0000-0000-000000000000"]);
  const pById = new Map((profiles ?? []).map((p) => [p.id, p]));
  const messages: MessageView[] = page
    .map((r) => ({
      id: r.id,
      conversation_id: r.conversation_id,
      sender_id: r.sender_id,
      content: r.content,
      created_at: r.created_at,
      edited_at: r.edited_at,
      deleted_at: r.deleted_at,
      sender: pById.get(r.sender_id) ?? null,
      attachments: toAttachmentViews(r.message_attachments),
    }))
    .reverse();
  return { messages, hasMore };
}

/** Recent calls for a conversation (history / missed indicator). */
export async function listRecentCalls(supabase: Db, conversationId: string): Promise<CallView[]> {
  const { data } = await supabase
    .from("calls")
    .select("id, conversation_id, type, status, started_by, created_at, ended_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(10);
  return (data ?? []).map((c) => ({ ...c, room_name: "", participants: [] })) as CallView[];
}
