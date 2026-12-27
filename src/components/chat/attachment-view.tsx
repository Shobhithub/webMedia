"use client";

import { useEffect, useState } from "react";
import { Download, FileText, Loader2, AlertCircle } from "lucide-react";
import { apiJson, formatBytes } from "@/lib/client/api";
import type { AttachmentView as AttachmentData } from "@/lib/models";

/**
 * Renders one attachment. Media is loaded through a short-lived signed URL that
 * the server issues only after a membership check. Local (optimistic) files use
 * a blob preview and never leave the browser until the upload completes.
 */
export function AttachmentView({ att, previewUrl }: { att: AttachmentData; previewUrl?: string }) {
  const [url, setUrl] = useState<string | null>(previewUrl ?? null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const isLocal = Boolean(previewUrl);

  async function load() {
    setLoading(true);
    setError(null);
    const res = await apiJson<{ url: string }>(`/api/attachments/${att.id}`);
    setLoading(false);
    if (!res.ok) setError(res.error);
    else setUrl(res.data.url);
  }

  useEffect(() => {
    if (!isLocal && (att.kind === "image" || att.kind === "video" || att.kind === "audio")) void load();
    // Load once per attachment id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [att.id]);

  async function download() {
    if (isLocal) return;
    setLoading(true);
    const res = await apiJson<{ url: string }>(`/api/attachments/${att.id}`);
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    window.open(res.data.url, "_blank", "noopener,noreferrer");
  }

  if (att.kind === "image") {
    if (error) return <ErrorBox message={error} onRetry={load} />;
    if (!url) return <Placeholder label="Loading image…" />;
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={url} alt={att.file_name} className="max-h-72 max-w-full rounded-md object-contain" loading="lazy" />
    );
  }
  if (att.kind === "video") {
    if (error) return <ErrorBox message={error} onRetry={load} />;
    if (!url) return <Placeholder label="Loading video…" />;
    return <video src={url} controls preload="metadata" className="max-h-72 max-w-full rounded-md" aria-label={att.file_name} />;
  }
  if (att.kind === "audio") {
    if (error) return <ErrorBox message={error} onRetry={load} />;
    if (!url) return <Placeholder label="Loading audio…" />;
    return <audio src={url} controls preload="metadata" className="w-full max-w-xs" aria-label={att.file_name} />;
  }
  return (
    <div className="flex items-center gap-3 rounded-md border bg-background/60 p-3">
      <FileText className="h-8 w-8 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{att.file_name}</p>
        <p className="text-xs text-muted-foreground">{formatBytes(att.size_bytes)}</p>
        {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
      </div>
      {!isLocal ? (
        <button
          type="button"
          onClick={download}
          disabled={loading}
          className="rounded-md p-2 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          aria-label={`Download ${att.file_name}`}
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
        </button>
      ) : null}
    </div>
  );
}

function Placeholder({ label }: { label: string }) {
  return (
    <div className="flex h-24 w-48 items-center justify-center gap-2 rounded-md bg-muted text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {label}
    </div>
  );
}

function ErrorBox({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex items-center gap-2 rounded-md border border-destructive/40 p-3 text-sm text-destructive">
      <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />
      <span className="flex-1">{message}</span>
      <button type="button" onClick={onRetry} className="underline underline-offset-2">Retry</button>
    </div>
  );
}
