import { MessageCircle } from "lucide-react";
import { NewConversationDialog } from "@/components/layout/new-conversation-dialog";

export const metadata = { title: "Chats — webMedia" };

export default function ChatsIndex() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
      <MessageCircle className="h-10 w-10 text-muted-foreground" aria-hidden />
      <h1 className="text-lg font-semibold">Select a conversation</h1>
      <p className="max-w-sm text-sm text-muted-foreground">Choose a chat from the list, or start a new direct message or group.</p>
      <NewConversationDialog />
    </div>
  );
}
