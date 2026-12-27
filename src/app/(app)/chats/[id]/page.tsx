import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ChatView } from "@/components/chat/chat-view";
import { loadConversationDetail, loadMessagePage, listRecentCalls } from "@/lib/data/conversations";
import { isLiveKitConfigured } from "@/lib/env";
import { deriveConversationTitle } from "@/lib/models";
import { isUuid } from "@/lib/constants";

export const dynamic = "force-dynamic";

export default async function ConversationPage({ params }: { params: { id: string } }) {
  if (!isUuid(params.id)) notFound();
  const supabase = createClient()!;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) notFound();

  // Membership is enforced by RLS: non-members get null and see the same 404 as a missing chat.
  const detail = await loadConversationDetail(supabase, params.id, user.id);
  if (!detail) notFound();

  const [page, calls] = await Promise.all([
    loadMessagePage(supabase, params.id, null),
    listRecentCalls(supabase, params.id),
  ]);
  const title = deriveConversationTitle(
    detail.conversation.type,
    detail.conversation.name,
    detail.members.map((m) => ({ id: m.id, display_name: m.display_name, avatar_url: m.avatar_url })),
    user.id,
  ).title;

  const { data: meProfile } = await supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle();

  return (
    <ChatView
      conversation={{ id: detail.conversation.id, type: detail.conversation.type, name: detail.conversation.name, title, createdAt: detail.conversation.created_at }}
      members={detail.members}
      meId={user.id}
      meName={meProfile?.display_name ?? "Member"}
      myRole={detail.me.role}
      initialMessages={page.messages}
      initialHasMore={page.hasMore}
      recentCalls={calls}
      livekitReady={isLiveKitConfigured()}
    />
  );
}
