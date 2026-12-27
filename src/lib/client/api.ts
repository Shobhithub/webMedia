/** Small helpers for calling our own API routes from client components. */

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

export async function apiJson<T = unknown>(url: string, init?: RequestInit): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      ...init,
      headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string } & T;
    if (!res.ok) return { ok: false, status: res.status, error: body.error ?? "Request failed. Please try again." };
    return { ok: true, data: body as T };
  } catch {
    return { ok: false, status: 0, error: "Network error. Check your connection and try again." };
  }
}

/** Upload multipart form data with progress reporting (fetch has no upload progress). */
export function uploadWithProgress<T = unknown>(
  url: string,
  form: FormData,
  onProgress: (fraction: number) => void,
): Promise<ApiResult<T>> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      let body: { error?: string } & T;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        body = {} as { error?: string } & T;
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve({ ok: true, data: body as T });
      else resolve({ ok: false, status: xhr.status, error: body.error ?? "Upload failed. Please try again." });
    };
    xhr.onerror = () => resolve({ ok: false, status: 0, error: "Network error during upload. Check your connection." });
    xhr.onabort = () => resolve({ ok: false, status: 0, error: "Upload was cancelled." });
    xhr.send(form);
  });
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
