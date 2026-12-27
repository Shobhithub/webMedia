/**
 * Database types matching supabase/migrations/*.sql.
 * Keep in sync with the migrations. In a linked project you can regenerate with
 * `npm run db:types` (requires the Supabase CLI).
 */

export type ConversationType = "direct" | "group";
export type MemberRole = "member" | "admin";
export type CallType = "audio" | "video";
export type CallStatus = "pending" | "active" | "ended" | "missed";
export type CallParticipantStatus = "invited" | "joined" | "left" | "declined" | "missed";

type Ts = string;

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: { id: string; username: string; display_name: string; avatar_url: string | null; bio: string | null; created_at: Ts; updated_at: Ts };
        Insert: { id: string; username: string; display_name: string; avatar_url?: string | null; bio?: string | null; created_at?: Ts; updated_at?: Ts };
        Update: { id?: string; username?: string; display_name?: string; avatar_url?: string | null; bio?: string | null; created_at?: Ts; updated_at?: Ts };
        Relationships: [];
      };
      conversations: {
        Row: { id: string; type: ConversationType; name: string | null; created_by: string | null; created_at: Ts; updated_at: Ts };
        Insert: { id?: string; type: ConversationType; name?: string | null; created_by?: string | null; created_at?: Ts; updated_at?: Ts };
        Update: { id?: string; type?: ConversationType; name?: string | null; created_by?: string | null; created_at?: Ts; updated_at?: Ts };
        Relationships: [];
      };
      conversation_members: {
        Row: { conversation_id: string; user_id: string; role: MemberRole; joined_at: Ts; last_read_at: Ts | null; left_at: Ts | null };
        Insert: { conversation_id: string; user_id: string; role?: MemberRole; joined_at?: Ts; last_read_at?: Ts | null; left_at?: Ts | null };
        Update: { conversation_id?: string; user_id?: string; role?: MemberRole; joined_at?: Ts; last_read_at?: Ts | null; left_at?: Ts | null };
        Relationships: [];
      };
      messages: {
        Row: { id: string; conversation_id: string; sender_id: string; content: string; created_at: Ts; edited_at: Ts | null; deleted_at: Ts | null };
        Insert: { id?: string; conversation_id: string; sender_id: string; content: string; created_at?: Ts; edited_at?: Ts | null; deleted_at?: Ts | null };
        Update: { id?: string; conversation_id?: string; sender_id?: string; content?: string; created_at?: Ts; edited_at?: Ts | null; deleted_at?: Ts | null };
        Relationships: [
          {
            foreignKeyName: "message_attachments_message_id_fkey";
            columns: ["id"];
            isOneToOne: false;
            referencedRelation: "message_attachments";
            referencedColumns: ["message_id"];
          },
        ];
      };
      message_attachments: {
        Row: { id: string; message_id: string; uploader_id: string; file_name: string; content_type: string; size_bytes: number; storage_path: string; width: number | null; height: number | null; created_at: Ts };
        Insert: { id?: string; message_id: string; uploader_id: string; file_name: string; content_type: string; size_bytes: number; storage_path: string; width?: number | null; height?: number | null; created_at?: Ts };
        Update: { id?: string; message_id?: string; uploader_id?: string; file_name?: string; content_type?: string; size_bytes?: number; storage_path?: string; width?: number | null; height?: number | null; created_at?: Ts };
        Relationships: [];
      };
      calls: {
        Row: { id: string; conversation_id: string; type: CallType; status: CallStatus; started_by: string; room_name: string; created_at: Ts; ended_at: Ts | null };
        Insert: { id?: string; conversation_id: string; type: CallType; status?: CallStatus; started_by: string; room_name: string; created_at?: Ts; ended_at?: Ts | null };
        Update: { id?: string; conversation_id?: string; type?: CallType; status?: CallStatus; started_by?: string; room_name?: string; created_at?: Ts; ended_at?: Ts | null };
        Relationships: [];
      };
      call_participants: {
        Row: { call_id: string; user_id: string; status: CallParticipantStatus; joined_at: Ts | null; left_at: Ts | null; created_at: Ts };
        Insert: { call_id: string; user_id: string; status?: CallParticipantStatus; joined_at?: Ts | null; left_at?: Ts | null; created_at?: Ts };
        Update: { call_id?: string; user_id?: string; status?: CallParticipantStatus; joined_at?: Ts | null; left_at?: Ts | null; created_at?: Ts };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      create_conversation: {
        Args: { p_type: ConversationType; p_name?: string | null; p_member_ids: string[]; p_creator?: string };
        Returns: string;
      };
      add_conversation_members: { Args: { p_conversation_id: string; p_user_ids: string[] }; Returns: boolean };
      remove_conversation_member: { Args: { p_conversation_id: string; p_user_id: string }; Returns: boolean };
      rename_conversation: { Args: { p_conversation_id: string; p_name: string }; Returns: boolean };
      mark_conversation_read: { Args: { p_conversation_id: string }; Returns: boolean };
      add_call_participants: { Args: { p_call_id: string; p_user_ids: string[] }; Returns: boolean };
      end_call: { Args: { p_call_id: string }; Returns: boolean };
      is_conversation_member: { Args: { p_conversation_id: string }; Returns: boolean };
      username_available: { Args: { p_username: string }; Returns: boolean };
      unread_counts: {
        Args: Record<string, never>;
        Returns: { conversation_id: string; unread: number }[];
      };
      conversation_last_messages: {
        Args: { p_conversation_ids: string[] };
        Returns: {
          conversation_id: string;
          id: string;
          content: string;
          sender_id: string;
          created_at: Ts;
          deleted_at: Ts | null;
        }[];
      };
    };
    Enums: {
      conversation_type: ConversationType;
      member_role: MemberRole;
      call_type: CallType;
      call_status: CallStatus;
      call_participant_status: CallParticipantStatus;
    };
    CompositeTypes: Record<string, never>;
  };
}
