/**
 * App-wide constants and safety rules for files, calls, and storage paths.
 * These are deliberately framework-agnostic so they can be unit tested and
 * reused on the server and the client.
 */

/** Default maximum upload size: 25 MB. */
export const DEFAULT_MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

/** Default max participants per call. */
export const DEFAULT_MAX_CALL_PARTICIPANTS = 8;

/** Hard limit we refuse to exceed even if misconfigured. */
export const ABSOLUTE_MAX_CALL_PARTICIPANTS = 50;

export const MAX_MESSAGE_LENGTH = 4000;
export const MAX_USERNAME_LENGTH = 20;
export const MIN_USERNAME_LENGTH = 3;
export const MAX_DISPLAY_NAME_LENGTH = 50;
export const MAX_BIO_LENGTH = 280;
export const MAX_GROUP_NAME_LENGTH = 50;
export const MAX_GROUP_MEMBERS = 50;

/**
 * The ONLY MIME types we ever accept. Executable files, HTML, SVG (can carry
 * scripts), and archives (can hide executables) are intentionally excluded.
 * We never trust the browser-provided MIME type alone — uploads are re-checked
 * against a detected/actual content type where possible, and the extension is
 * never used for authorization.
 */
export const ALLOWED_MIME_TYPES: readonly string[] = [
  // Images
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  // Video
  "video/mp4",
  "video/webm",
  "video/ogg",
  "video/quicktime",
  // Audio
  "audio/mpeg",
  "audio/wav",
  "audio/x-wav",
  "audio/ogg",
  "audio/webm",
  "audio/mp4",
  "audio/aac",
  "audio/x-m4a",
  // Documents
  "application/pdf",
  "text/plain",
  "text/csv",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/rtf",
  "application/vnd.oasis.opendocument.text",
] as const;

/** Categories used to decide how to render a preview. */
export type AttachmentKind = "image" | "video" | "audio" | "file";

const IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
]);
const VIDEO_TYPES = new Set([
  "video/mp4",
  "video/webm",
  "video/ogg",
  "video/quicktime",
]);
const AUDIO_TYPES = new Set([
  "audio/mpeg",
  "audio/wav",
  "audio/x-wav",
  "audio/ogg",
  "audio/webm",
  "audio/mp4",
  "audio/aac",
  "audio/x-m4a",
]);

export function isAllowedMimeType(contentType: string): boolean {
  // Normalize: strip any parameters (e.g. "text/plain; charset=utf-8").
  const cleaned = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  return ALLOWED_MIME_TYPES.includes(cleaned);
}

export function attachmentKind(contentType: string): AttachmentKind {
  const cleaned = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (IMAGE_TYPES.has(cleaned)) return "image";
  if (VIDEO_TYPES.has(cleaned)) return "video";
  if (AUDIO_TYPES.has(cleaned)) return "audio";
  return "file";
}

/**
 * Storage object path. The first segment is the conversation id and the second
 * is the uploader id — both are server-validated, never trusting client input.
 * Example: conversations/{conversationId}/{uploaderId}/{uuid}-{safeName}
 */
export function buildStoragePath(
  conversationId: string,
  uploaderId: string,
  fileName: string,
): string {
  const safe = sanitizeFileName(fileName);
  const unique = cryptoRandomId();
  return `conversations/${conversationId}/${uploaderId}/${unique}-${safe}`;
}

/** Extract the conversation id segment from a storage object path. */
export function conversationIdFromPath(
  objectName: string,
): string | null {
  const parts = objectName.split("/");
  if (parts.length < 2) return null;
  const maybe = parts[1];
  return isUuid(maybe) ? maybe : null;
}

/** Extract the uploader id segment from a storage object path. */
export function uploaderIdFromPath(objectName: string): string | null {
  const parts = objectName.split("/");
  if (parts.length < 3) return null;
  const maybe = parts[2];
  return isUuid(maybe) ? maybe : null;
}

/**
 * Remove path traversal and control characters from a filename. We keep only a
 * safe base name and never trust it for authorization (the path segments carry
 * the real conversation/uploader ids).
 */
export function sanitizeFileName(fileName: string): string {
  const base = fileName.includes("/")
    ? fileName.slice(fileName.lastIndexOf("/") + 1)
    : fileName;
  const cleaned = base.replace(/[^\w.\-]+/g, "_").replace(/_{2,}/g, "_");
  const truncated = cleaned.slice(0, 120);
  return truncated.length > 0 ? truncated : "file";
}

export function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value,
    )
  );
}

/** Generate an unpredictable id (room names, filenames, nonce). */
export function cryptoRandomId(): string {
  // Prefer the Web Crypto API (available in browser + Node 18+).
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues !== "function") {
    throw new Error("Secure random source unavailable.");
  }
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Build an unpredictable, opaque LiveKit room name (never the conversation id). */
export function generateRoomName(conversationId: string): string {
  return `call-${cryptoRandomId()}`;
}

export const ATTACHMENTS_BUCKET = "attachments";
