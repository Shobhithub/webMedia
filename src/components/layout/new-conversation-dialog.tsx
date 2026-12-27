"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Search, UserPlus, Users } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createDirectConversationAction, createGroupAction, searchUsersAction, type UserSearchHit } from "@/app/actions/conversations";
import { createGroupSchema } from "@/lib/validations";
import { parseUsernames } from "@/lib/usernames";

/** Start a direct chat (search by username or name) or create a group. */
export function NewConversationDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"direct" | "group">("direct");
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<UserSearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [groupName, setGroupName] = useState("");
  const [groupMembers, setGroupMembers] = useState("");
  const [pending, start] = useTransition();

  useEffect(() => {
    if (tab !== "direct") return;
    if (query.trim().length < 2) {
      setHits([]);
      setSearchError(null);
      return;
    }
    const t = setTimeout(async () => {
      setSearching(true);
      const res = await searchUsersAction({ query });
      setSearching(false);
      if (res.ok) {
        setHits(res.data ?? []);
        setSearchError(null);
      } else setSearchError(res.error);
    }, 300);
    return () => clearTimeout(t);
  }, [query, tab]);

  function startDirect(username: string) {
    start(async () => {
      const res = await createDirectConversationAction({ username });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setOpen(false);
      router.push(`/chats/${res.data}`);
    });
  }

  function createGroup() {
    const usernames = parseUsernames(groupMembers);
    const parsed = createGroupSchema.safeParse({ name: groupName, memberUsernames: usernames });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Check the group details.");
      return;
    }
    start(async () => {
      const res = await createGroupAction(parsed.data);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setOpen(false);
      router.push(`/chats/${res.data}`);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" aria-label="New conversation"><Plus /> New</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>New conversation</DialogTitle>
          <DialogDescription>Only people you start a conversation with can see its messages.</DialogDescription>
        </DialogHeader>
        <div role="tablist" aria-label="Conversation type" className="grid grid-cols-2 gap-1 rounded-md bg-muted p-1">
          {(["direct", "group"] as const).map((t) => (
            <button
              key={t}
              role="tab"
              type="button"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`rounded-sm px-3 py-1.5 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${tab === t ? "bg-background shadow-sm" : "text-muted-foreground"}`}
            >
              {t === "direct" ? "Direct message" : "New group"}
            </button>
          ))}
        </div>

        {tab === "direct" ? (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="user-search">Search by username or name</Label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input id="user-search" className="pl-9" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Type at least 2 characters" autoComplete="off" />
              </div>
            </div>
            {searchError ? <p role="alert" className="text-sm text-destructive">{searchError}</p> : null}
            {searching ? <p className="text-sm text-muted-foreground" role="status">Searching…</p> : null}
            {!searching && query.trim().length >= 2 && hits.length === 0 && !searchError ? (
              <p className="text-sm text-muted-foreground">No users found.</p>
            ) : null}
            <ul className="divide-y rounded-md border" aria-label="Search results">
              {hits.map((u) => (
                <li key={u.id} className="flex items-center gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{u.display_name}</p>
                    <p className="truncate text-xs text-muted-foreground">@{u.username}</p>
                  </div>
                  <Button size="sm" variant="secondary" disabled={pending} onClick={() => startDirect(u.username)} aria-label={`Message ${u.display_name}`}>
                    <UserPlus /> Message
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); createGroup(); }}>
            <div className="space-y-1.5">
              <Label htmlFor="group-name">Group name</Label>
              <Input id="group-name" value={groupName} onChange={(e) => setGroupName(e.target.value)} maxLength={50} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="group-members">Members (usernames)</Label>
              <Input id="group-members" value={groupMembers} onChange={(e) => setGroupMembers(e.target.value)} placeholder="alice, bob, carol" autoComplete="off" />
              <p className="text-xs text-muted-foreground">Separate usernames with commas or spaces. You will be added automatically as admin.</p>
            </div>
            <Button type="submit" className="w-full" disabled={pending}><Users /> {pending ? "Creating…" : "Create group"}</Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
