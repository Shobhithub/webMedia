"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Crown, UserMinus, LogOut, Phone, Video, Users } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { addGroupMembersAction, leaveGroupAction, removeMemberAction, renameGroupAction } from "@/app/actions/conversations";
import { formatDateLabel } from "@/lib/utils";
import { parseUsernames } from "@/lib/usernames";
import type { CallView, MemberView } from "@/lib/models";
import { memberUsernamesSchema, renameGroupSchema } from "@/lib/validations";

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  conversationId: string;
  type: "direct" | "group";
  title: string;
  members: MemberView[];
  meId: string;
  myRole: "member" | "admin";
  recentCalls: CallView[];
  createdAt: string;
}

/** Details for a direct or group conversation: members, roles, group admin tools, call history. */
export function ConversationDetailsDialog(props: Props) {
  const { open, onOpenChange, conversationId, type, title, members, meId, myRole, recentCalls, createdAt } = props;
  const router = useRouter();
  const [pending, start] = useTransition();
  const isAdmin = myRole === "admin";
  const [newName, setNewName] = useState(title);
  const [addInput, setAddInput] = useState("");

  function run(fn: () => Promise<{ ok: boolean; error?: string }>, okMsg?: string, after?: () => void) {
    start(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.error ?? "Something went wrong.");
      else {
        if (okMsg) toast.success(okMsg);
        after?.();
        router.refresh();
      }
    });
  }

  function rename() {
    const parsed = renameGroupSchema.safeParse({ conversationId, name: newName });
    if (!parsed.success) return toast.error(parsed.error.issues[0]?.message ?? "Invalid name.");
    run(() => renameGroupAction(parsed.data), "Group renamed.");
  }

  function addMembers() {
    const usernames = parseUsernames(addInput);
    const parsed = memberUsernamesSchema.safeParse({ memberUsernames: usernames });
    if (!parsed.success) return toast.error(parsed.error.issues[0]?.message ?? "Enter usernames.");
    run(() => addGroupMembersAction({ conversationId, memberUsernames: usernames }), "Members added.", () => setAddInput(""));
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{type === "group" ? "Group details" : "Conversation details"}</DialogTitle>
          <DialogDescription>
            {type === "group" ? `Created ${formatDateLabel(createdAt)}. Admins can manage members.` : "Direct conversation"}
          </DialogDescription>
        </DialogHeader>

        <section aria-labelledby="members-heading" className="space-y-2">
          <h2 id="members-heading" className="flex items-center gap-2 text-sm font-semibold">
            <Users className="h-4 w-4" aria-hidden /> Members ({members.length})
          </h2>
          <ul className="divide-y rounded-md border">
            {members.map((m) => (
              <li key={m.id} className="flex items-center gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {m.display_name} {m.id === meId ? <span className="text-muted-foreground">(you)</span> : null}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">@{m.username}</p>
                </div>
                {m.role === "admin" ? <Badge variant="secondary"><Crown className="mr-1 h-3 w-3" aria-hidden />Admin</Badge> : null}
                {type === "group" && isAdmin && m.id !== meId ? (
                  <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => removeMemberAction({ conversationId, userId: m.id }), `Removed ${m.display_name}.`)} aria-label={`Remove ${m.display_name}`}>
                    <UserMinus />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>

        {type === "group" && isAdmin ? (
          <>
            <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); rename(); }}>
              <Label htmlFor="rename-group">Group name</Label>
              <div className="flex gap-2">
                <Input id="rename-group" value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={50} />
                <Button type="submit" variant="secondary" disabled={pending || newName.trim() === title}>Rename</Button>
              </div>
            </form>
            <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); addMembers(); }}>
              <Label htmlFor="add-members">Add members by username</Label>
              <div className="flex gap-2">
                <Input id="add-members" value={addInput} onChange={(e) => setAddInput(e.target.value)} placeholder="alice, bob" autoComplete="off" />
                <Button type="submit" variant="secondary" disabled={pending || !addInput.trim()}>Add</Button>
              </div>
            </form>
          </>
        ) : null}

        <section aria-labelledby="calls-heading" className="space-y-2">
          <h2 id="calls-heading" className="text-sm font-semibold">Recent calls</h2>
          {recentCalls.length === 0 ? (
            <p className="text-sm text-muted-foreground">No calls yet.</p>
          ) : (
            <ul className="divide-y rounded-md border text-sm">
              {recentCalls.map((c) => (
                <li key={c.id} className="flex items-center gap-3 p-3">
                  {c.type === "video" ? <Video className="h-4 w-4" aria-hidden /> : <Phone className="h-4 w-4" aria-hidden />}
                  <span className="flex-1">{c.type === "video" ? "Video" : "Voice"} call</span>
                  <Badge variant={c.status === "missed" ? "destructive" : "outline"}>{c.status}</Badge>
                  <time className="text-xs text-muted-foreground" dateTime={c.created_at}>{formatDateLabel(c.created_at)}</time>
                </li>
              ))}
            </ul>
          )}
        </section>

        {type === "group" ? (
          <div className="flex justify-end">
            <Button variant="destructive" disabled={pending} onClick={() => run(() => leaveGroupAction({ conversationId }), "You left the group.", () => { onOpenChange(false); router.push("/chats"); })}>
              <LogOut /> Leave group
            </Button>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
