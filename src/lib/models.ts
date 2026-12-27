import { attachmentKind } from "@/lib/constants";
import type {
  ConversationType,
  MemberRole,
} from "@/lib/supabase/database.types";

export interface ProfileLite {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
}

export interface MemberView extends ProfileLite {
  role: MemberRole;
  last_read_at: string | null;
}

export interface LastMessageView {
  id: string;
  content: string;
  sender_id: string;
  created_at: string;
  deleted_at: string | null;
}

export interface ConversationSummary {
  id: string;
  type: ConversationType;
  isGroup: boolean;
  title: string;
  avatarUrl: string | null;
  otherUserId: string | null;
  members: MemberView[];
  lastMessage: LastMessageView | null;
  lastActivity: string;
  unreadCount: number;
  myRole: MemberRole | null;
}

export interface AttachmentView {
  id: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  kind: "image" | "video" | "audio" | "file";
  width: number | null;
  height: number | null;
}

export interface MessageView {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  created_at: string;
  edited_at: string | null;
  deleted_at: string | null;
  sender: ProfileLite | null;
  attachments: AttachmentView[];
}

export interface CallParticipantView {
  user_id: string;
  status: string;
  joined_at: string | null;
  left_at: string | null;
  profile: ProfileLite | null;
}

export interface CallView {
  id: string;
  conversation_id: string;
  type: "audio" | "video";
  status: "pending" | "active" | "ended" | "missed";
  started_by: string;
  room_name: string;
  created_at: string;
  ended_at: string | null;
  participants: CallParticipantView[];
}

/**
 * Compute the display title for a conversation. For a direct conversation the
 * title is the other participant's display name; for a group it is the
 * group name. Pure & unit-testable.
 */
export function deriveConversationTitle(
  type: ConversationType,
  groupName: string | null,
  members: { id: string; display_name: string; avatar_url: string | null }[],
  currentUserId: string,
): { title: string; avatarUrl: string | null; otherUserId: string | null } {
  if (type === "direct") {
    const other = members.find((m) => m.id !== currentUserId);
    if (other) {
      return { title: other.display_name, avatarUrl: other.avatar_url, otherUserId: other.id };
    }
    return { title: "Direct chat", avatarUrl: null, otherUserId: null };
  }
  return { title: groupName || "Group chat", avatarUrl: null, otherUserId: null };
}

type AttachmentRow = { id: string; file_name: string; content_type: string; size_bytes: number | string; width: number | null; height: number | null };

/** Accepts an embedded attachment list (array) or a single row; PostgREST may return either shape. */
export function toAttachmentViews(rows: AttachmentRow | AttachmentRow[] | null | undefined): AttachmentView[] {
  const list = rows == null ? [] : Array.isArray(rows) ? rows : [rows];
  return list.map((a) => ({
    id: a.id,
    file_name: a.file_name,
    content_type: a.content_type,
    size_bytes: Number(a.size_bytes),
    kind: attachmentKind(a.content_type),
    width: a.width,
    height: a.height,
  }));
}

