"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { BellRing, Search, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { cn, formatDateLabel, initials } from "@/lib/utils";
import type { ConversationSummary } from "@/lib/models";

/**
 * Conversation list sorted by latest activity. Realtime keeps previews and unread
 * counts live; membership changes trigger a server refresh.
 */
export function ConversationList({ initial, meId }: { initial: ConversationSummary[]; meId: string }) {
  const [items, setItems] = useState(initial);
  const router = useRouter();
  const pathname = usePathname();
  const activeId = pathname.startsWith("/chats/") ? pathname.split("/")[2] : null;

  useEffect(() => setItems(initial), [initial]);

  useEffect(() => {
    const supabase = createClient();
    if (!supabase) return;
    const channel = supabase
      .channel(`conv-list:${meId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (payload) => {
        const m = payload.new as { id: string; conversation_id: string; sender_id: string; content: string; created_at: string; deleted_at: string | null };
        setItems((prev) => {
          const idx = prev.findIndex((c) => c.id === m.conversation_id);
          if (idx < 0) return prev;
          const c = prev[idx]!;
          const updated = {
            ...c,
            lastMessage: { id: m.id, content: m.content, sender_id: m.sender_id, created_at: m.created_at, deleted_at: m.deleted_at },
            lastActivity: m.created_at,
            unreadCount: m.sender_id !== meId && m.conversation_id !== activeId ? c.unreadCount + 1 : c.unreadCount,
          };
          return [updated, ...prev.filter((x) => x.id !== c.id)];
        });
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "conversation_members", filter: `user_id=eq.${meId}` }, () => {
        router.refresh();
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "conversation_members", filter: `user_id=eq.${meId}` }, (payload) => {
        const row = payload.new as { left_at: string | null };
        if (row.left_at) router.refresh();
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [meId, router, activeId]);

  // Clear the badge locally when opening a conversation.
  useEffect(() => {
    if (!activeId) return;
    setItems((prev) => prev.map((c) => (c.id === activeId ? { ...c, unreadCount: 0 } : c)));
  }, [activeId]);

  const [query, setQuery] = useState("");
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? items.filter((c) => c.title.toLowerCase().includes(q)) : items;
  }, [items, query]);

  const search = (
    <div className="bg-background px-3 py-2">
      <label htmlFor="conv-search" className="sr-only">Search conversations</label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input
          id="conv-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search or start a new chat"
          className="h-9 w-full rounded-lg bg-wa-panel pl-9 pr-3 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>
    </div>
  );

  if (items.length === 0) {
    return (
      <div className="flex-1">
        {search}
        <div className="px-4 py-8 text-center text-sm text-muted-foreground">
          <p className="font-medium text-foreground">No conversations yet</p>
          <p className="mt-1">Use <span className="font-medium">New</span> to message someone or create a group.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
    {search}
    <nav aria-label="Conversations" className="flex-1 overflow-y-auto">
      {rows.length === 0 ? <p className="px-4 py-6 text-center text-sm text-muted-foreground">No chats match “{query}”.</p> : null}
      <ul>
        {rows.map((c) => {
          const active = c.id === activeId;
          const preview = c.lastMessage
            ? c.lastMessage.deleted_at
              ? "Message deleted"
              : (c.lastMessage.sender_id === meId ? "You: " : "") + c.lastMessage.content
            : "No messages yet";
          return (
            <li key={c.id}>
              <Link
                href={`/chats/${c.id}`}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 px-3 py-2.5 transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none",
                  active && "bg-accent",
                )}
              >
                <Avatar className="h-10 w-10">
                  <AvatarFallback aria-hidden>{c.isGroup ? <Users className="h-4 w-4" /> : initials(c.title)}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className={cn("truncate text-sm", c.unreadCount > 0 ? "font-semibold" : "font-medium")}>{c.title}</span>
                    <time className="shrink-0 text-xs text-muted-foreground" dateTime={c.lastActivity}>
                      {formatDateLabel(c.lastActivity)}
                    </time>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className={cn("truncate text-xs", c.unreadCount > 0 ? "text-foreground" : "text-muted-foreground")}>{preview}</span>
                    {c.unreadCount > 0 ? (
                      <Badge aria-label={`${c.unreadCount} unread`} className="shrink-0 px-2">
                        {c.unreadCount > 99 ? "99+" : c.unreadCount}
                      </Badge>
                    ) : null}
                  </div>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="sr-only">
        <BellRing aria-hidden /> Incoming calls appear as a prompt anywhere in the app.
      </p>
    </nav>
    </div>
  );
}
