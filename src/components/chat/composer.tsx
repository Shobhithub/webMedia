"use client";

import { useRef } from "react";
import { Paperclip, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatBytes } from "@/lib/client/api";
import { MAX_MESSAGE_LENGTH } from "@/lib/constants";

interface Props {
  value: string;
  onChange: (v: string) => void;
  file: File | null;
  onFile: (f: File | null) => void;
  onSend: () => void;
  onTyping: () => void;
  disabled?: boolean;
  acceptTypes: string;
  maxBytes: number;
  error: string | null;
}

/** Enter sends; Shift+Enter inserts a newline. */
export function Composer({ value, onChange, file, onFile, onSend, onTyping, disabled, acceptTypes, maxBytes, error }: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  const canSend = !disabled && (value.trim().length > 0 || file !== null);
  const tooLong = value.length > MAX_MESSAGE_LENGTH;

  return (
    <div className="bg-wa-panel px-3 py-2">
      {error ? <p role="alert" className="mb-2 text-sm text-destructive">{error}</p> : null}
      {file ? (
        <div className="mb-2 flex items-center gap-2 rounded-md border bg-muted/50 px-3 py-2 text-sm">
          <Paperclip className="h-4 w-4 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1 truncate">{file.name}</span>
          <span className="text-xs text-muted-foreground">{formatBytes(file.size)}</span>
          <button type="button" className="rounded p-1 hover:bg-accent" onClick={() => { onFile(null); if (fileInput.current) fileInput.current.value = ""; }} aria-label="Remove attachment">
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}
      <form
        className="flex items-end gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (canSend && !tooLong) onSend();
        }}
      >
        <input
          ref={fileInput}
          type="file"
          id="attachment-input"
          className="sr-only"
          accept={acceptTypes}
          disabled={disabled}
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            onFile(f);
          }}
        />
        <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0 rounded-full" disabled={disabled} onClick={() => fileInput.current?.click()} aria-label={`Attach file (max ${Math.round(maxBytes / (1024 * 1024))} MB)`} title={`Attach file (max ${Math.round(maxBytes / (1024 * 1024))} MB)`}>
          <Paperclip />
        </Button>
        <div className="flex-1 rounded-3xl bg-background shadow-sm">
          <label htmlFor="composer" className="sr-only">Message</label>
          <textarea
            id="composer"
            value={value}
            onChange={(e) => {
              onChange(e.target.value);
              onTyping();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                if (canSend && !tooLong) onSend();
              }
            }}
            rows={1}
            maxLength={MAX_MESSAGE_LENGTH + 500}
            placeholder="Write a message — Enter to send, Shift+Enter for a new line"
            disabled={disabled}
            aria-invalid={tooLong}
            className="max-h-40 min-h-[42px] w-full resize-y rounded-3xl border-0 bg-transparent px-4 py-2.5 text-[15px] focus-visible:outline-none focus-visible:ring-0 disabled:opacity-50"
          />
          {value.length > MAX_MESSAGE_LENGTH * 0.9 ? (
            <p className={`mt-1 text-right text-xs ${tooLong ? "text-destructive" : "text-muted-foreground"}`}>
              {value.length}/{MAX_MESSAGE_LENGTH}
            </p>
          ) : null}
        </div>
        <Button type="submit" size="icon" className="h-11 w-11 shrink-0 rounded-full" disabled={!canSend || tooLong} aria-label="Send message">
          <Send />
        </Button>
      </form>
    </div>
  );
}
