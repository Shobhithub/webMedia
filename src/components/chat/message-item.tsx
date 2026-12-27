"use client";

import { useState } from "react";
import { Pencil, Trash2, Check, X, AlertCircle, RotateCcw } from "lucide-react";
import { cn, formatTime, initials } from "@/lib/utils";
import { AttachmentView } from "@/components/chat/attachment-view";
import { Button } from "@/components/ui/button";
import type { MessageView, AttachmentView as AttachmentData } from "@/lib/models";

export interface LocalMessage extends MessageView {
  local?: { status: "sending" | "failed"; progress?: number; previewUrl?: string; kind?: AttachmentData["kind"] };
}

interface Props {
  message: LocalMessage;
  mine: boolean;
  showSender: boolean;
  seen: string | null;
  onEdit: (id: string, content: string) => Promise<boolean>;
  onDelete: (id: string) => void;
  onRetry?: (id: string) => void;
  onDiscard?: (id: string) => void;
  className?: string;
}

/** One message bubble. Text is rendered as plain React text: never as HTML. */
export function MessageItem({ message, mine, showSender, seen, onEdit, onDelete, onRetry, onDiscard, className }: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const [saving, setSaving] = useState(false);
  const deleted = Boolean(message.deleted_at);
  const name = message.sender?.display_name ?? "Unknown";

  async function save() {
    const text = draft.trim();
    if (!text || text === message.content) {
      setEditing(false);
      return;
    }
    setSaving(true);
    const ok = await onEdit(message.id, text);
    setSaving(false);
    if (ok) setEditing(false);
  }

  return (
    <li className={cn("group flex gap-2", mine ? "flex-row-reverse" : "flex-row", className)}>
      {!mine ? (
        <div className={cn("mt-1 h-8 w-8 shrink-0 rounded-full bg-muted text-center text-xs leading-8 font-medium", !showSender && "invisible")} aria-hidden>
          {initials(name)}
        </div>
      ) : null}
      <div className={cn("flex max-w-[85%] flex-col sm:max-w-[65%]", mine ? "items-end" : "items-start")}>
        {showSender && !mine ? <span className="mb-0.5 px-1 text-xs text-muted-foreground">{name}</span> : null}
        <div
          className={cn(
            "relative rounded-lg px-2.5 pb-1.5 pt-1.5 text-[14.2px] text-foreground shadow-[0_1px_0.5px_rgba(11,20,26,0.13)]",
            mine ? "rounded-tr-none bg-wa-out" : "rounded-tl-none bg-wa-in",
            message.local?.status === "sending" && "opacity-70",
            message.local?.status === "failed" && "ring-2 ring-destructive",
          )}
        >
          {deleted ? (
            <p className="italic opacity-80">This message was deleted.</p>
          ) : editing ? (
            <div className="flex flex-col gap-2">
              <label htmlFor={`edit-${message.id}`} className="sr-only">Edit message</label>
              <textarea
                id={`edit-${message.id}`}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void save();
                  }
                  if (e.key === "Escape") setEditing(false);
                }}
                maxLength={4000}
                rows={2}
                className="w-full min-w-[12rem] resize-none rounded-md border bg-background p-2 text-foreground"
              />
              <div className="flex justify-end gap-1">
                <Button size="sm" variant="ghost" onClick={() => setEditing(false)} aria-label="Cancel edit"><X /></Button>
                <Button size="sm" onClick={save} disabled={saving} aria-label="Save edit"><Check /></Button>
              </div>
            </div>
          ) : (
            <>
              {message.content ? <p className="whitespace-pre-wrap break-words">{message.content}</p> : null}
              {message.attachments.map((a) => (
                <div key={a.id} className={cn(message.content && "mt-2")}>
                  <AttachmentView att={a} previewUrl={message.local?.previewUrl} />
                </div>
              ))}
              {message.local?.status === "sending" && message.local.progress !== undefined ? (
                <div className="mt-2 h-1.5 w-40 overflow-hidden rounded bg-background/40" role="progressbar" aria-label="Upload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(message.local.progress * 100)}>
                  <div className="h-full bg-current transition-all" style={{ width: `${Math.round(message.local.progress * 100)}%` }} />
                </div>
              ) : null}
            </>
          )}
        </div>

        <div className="mt-0.5 flex flex-wrap items-center gap-2 px-1 text-[11px] text-muted-foreground">
          <time dateTime={message.created_at}>{formatTime(message.created_at)}</time>
          {message.edited_at && !deleted ? <span>· edited</span> : null}
          {message.local?.status === "sending" ? <span>· sending…</span> : null}
          {message.local?.status === "failed" ? (
            <span className="flex items-center gap-1 text-destructive" role="alert">
              <AlertCircle className="h-3 w-3" aria-hidden /> Not sent.
              {onRetry ? <button type="button" className="underline" onClick={() => onRetry(message.id)}><RotateCcw className="inline h-3 w-3" /> Retry</button> : null}
              {onDiscard ? <button type="button" className="underline" onClick={() => onDiscard(message.id)}>Discard</button> : null}
            </span>
          ) : null}
          {mine && seen && !deleted ? <span>· {seen}</span> : null}
          {mine && !deleted && !editing && !message.local ? (
            <span className="flex gap-1 opacity-100 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100">
              <button type="button" className="rounded p-0.5 hover:bg-accent" onClick={() => { setDraft(message.content); setEditing(true); }} aria-label="Edit message">
                <Pencil className="h-3 w-3" />
              </button>
              <button type="button" className="rounded p-0.5 hover:bg-accent" onClick={() => onDelete(message.id)} aria-label="Delete message">
                <Trash2 className="h-3 w-3" />
              </button>
            </span>
          ) : null}
        </div>
      </div>
    </li>
  );
}
