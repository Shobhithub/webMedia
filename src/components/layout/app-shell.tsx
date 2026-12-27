"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MessageCircle, UserCircle, LogOut, Settings2 } from "lucide-react";
import { ConversationList } from "@/components/layout/conversation-list";
import { NewConversationDialog } from "@/components/layout/new-conversation-dialog";
import { CallProvider } from "@/components/calls/call-provider";
import { Button } from "@/components/ui/button";
import { signOutAction } from "@/app/actions/auth";
import { cn, initials } from "@/lib/utils";
import type { ConversationSummary } from "@/lib/models";

interface Props {
  me: { id: string; username: string; displayName: string };
  conversations: ConversationSummary[];
  livekitReady: boolean;
  children: React.ReactNode;
}

/**
 * Responsive app frame. Desktop: sidebar + content side by side.
 * Mobile: the list is shown alone until a conversation is opened, then the chat takes the full screen.
 */
export function AppShell({ me, conversations, livekitReady, children }: Props) {
  const pathname = usePathname();
  // On small screens: the list alone at /chats; a chat or other page takes the full width.
  const listOnly = pathname === "/chats";

  return (
    <CallProvider userId={me.id}>
      <div className="flex h-dvh overflow-hidden bg-background md:bg-wa-wallpaper">
        <aside
          aria-label="Sidebar"
          className={cn(
            "h-full w-full flex-col border-r bg-background md:flex md:w-80 md:shrink-0 lg:w-[26rem]",
            listOnly ? "flex" : "hidden",
          )}
        >
          <header className="flex items-center justify-between gap-2 bg-wa-panel px-4 py-2.5">
            <Link href="/chats" className="flex items-center gap-2 text-lg font-semibold">
              <MessageCircle className="h-6 w-6 text-primary" aria-hidden /> webMedia
            </Link>
            <div className="flex items-center gap-1">
              <NewConversationDialog />
            </div>
          </header>
          <ConversationList initial={conversations} meId={me.id} />
          <footer className="flex items-center gap-2 bg-wa-panel px-3 py-2">
            <Link href="/profile" className="flex min-w-0 flex-1 items-center gap-2 rounded-md p-1 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold" aria-hidden>
                {initials(me.displayName)}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{me.displayName}</span>
                <span className="block truncate text-xs text-muted-foreground">@{me.username}</span>
              </span>
            </Link>
            <Link href="/profile" aria-label="Profile settings" className="rounded-md p-2 hover:bg-accent">
              <Settings2 className="h-4 w-4" />
            </Link>
            <form action={signOutAction}>
              <Button type="submit" variant="ghost" size="icon" aria-label="Sign out" title="Sign out">
                <LogOut />
              </Button>
            </form>
          </footer>
          {!livekitReady ? (
            <p className="border-t bg-amber-500/10 px-4 py-2 text-xs">Calls are off: LiveKit is not configured on the server.</p>
          ) : null}
        </aside>

        <main className={cn("min-w-0 flex-1 overflow-hidden", listOnly && "hidden md:block")} id="main">
          {children}
        </main>
      </div>
      <span className="sr-only">
        <UserCircle aria-hidden />
      </span>
    </CallProvider>
  );
}
