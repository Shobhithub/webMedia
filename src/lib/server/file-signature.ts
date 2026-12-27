/**
 * Content sniffing for uploads. We never trust the file name or the browser's
 * MIME type alone: the first bytes of the file must match a known signature
 * for an allowed type. Returns the canonical MIME type or null (reject).
 */
import { ALLOWED_MIME_TYPES } from "@/lib/constants";

const ascii = (s: string) => Array.from(s).map((c) => c.charCodeAt(0));

function startsWith(buf: Uint8Array, sig: number[], offset = 0): boolean {
  if (buf.length < offset + sig.length) return false;
  return sig.every((b, i) => buf[offset + i] === b);
}

function ftypBrand(buf: Uint8Array): string | null {
  if (!startsWith(buf, ascii("ftyp"), 4)) return null;
  return String.fromCharCode(...buf.slice(8, 12));
}

/**
 * Returns true only for genuinely textual data: valid UTF-8 with no control
 * characters other than tab, LF, CR, and form feed. Binary formats (executables,
 * archives) almost always contain such control bytes, so they fail here.
 */
function looksLikeText(buf: Uint8Array): boolean {
  for (const b of buf) {
    if (b === 0x09 || b === 0x0a || b === 0x0c || b === 0x0d) continue;
    if (b < 0x20 || b === 0x7f) return false;
  }
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(buf);
    return true;
  } catch {
    return false;
  }
}

/** Known executable / archive magic numbers. Always rejected, even if text-like. */
function isKnownExecutableOrArchive(buf: Uint8Array): boolean {
  return (
    startsWith(buf, ascii("MZ")) || // Windows PE
    startsWith(buf, [0x7f, 0x45, 0x4c, 0x46]) || // ELF
    startsWith(buf, [0xfe, 0xed, 0xfa, 0xce]) || // Mach-O (32)
    startsWith(buf, [0xfe, 0xed, 0xfa, 0xcf]) || // Mach-O (64)
    startsWith(buf, [0xce, 0xfa, 0xed, 0xfe]) || // Mach-O (reverse)
    startsWith(buf, [0xcf, 0xfa, 0xed, 0xfe]) || // Mach-O (reverse 64)
    startsWith(buf, [0xca, 0xfe, 0xba, 0xbe]) || // Java class / Mach-O fat
    startsWith(buf, ascii("PK\x03\x04")) || // ZIP (incl. docx/jar/apk)
    startsWith(buf, ascii("Rar!")) ||
    startsWith(buf, [0x1f, 0x8b]) || // gzip
    startsWith(buf, ascii("7z\xbc\xaf"))
  );
}

export function detectMimeType(buf: Uint8Array): string | null {
  if (isKnownExecutableOrArchive(buf)) return null;
  if (startsWith(buf, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(buf, ascii("GIF87a")) || startsWith(buf, ascii("GIF89a"))) return "image/gif";
  if (startsWith(buf, ascii("RIFF")) && startsWith(buf, ascii("WEBP"), 8)) return "image/webp";
  if (startsWith(buf, ascii("RIFF")) && startsWith(buf, ascii("WAVE"), 8)) return "audio/wav";
  if (startsWith(buf, [0x1a, 0x45, 0xdf, 0xa3])) {
    // EBML container: WebM (video or audio). We classify as video/webm.
    return "video/webm";
  }
  if (startsWith(buf, ascii("OggS"))) return "audio/ogg";
  if (startsWith(buf, ascii("ID3")) || (buf[0] === 0xff && ((buf[1] ?? 0) & 0xe0) === 0xe0)) {
    return "audio/mpeg";
  }
  if (startsWith(buf, ascii("%PDF-"))) return "application/pdf";
  if (startsWith(buf, ascii("{\\rtf"))) return "application/rtf";
  if (startsWith(buf, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
    // Legacy Office (OLE). Cannot distinguish doc/xls/ppt without parsing; we
    // reject to keep the allowlist strict.
    return null;
  }
  const brand = ftypBrand(buf);
  if (brand) {
    if (brand === "qt  ") return "video/quicktime";
    if (brand === "M4A " || brand === "M4B ") return "audio/mp4";
    if (["isom", "iso2", "iso5", "iso6", "mp41", "mp42", "avc1", "dash", "M4V "].includes(brand)) {
      return "video/mp4";
    }
    return null;
  }
  // Office Open XML (docx/xlsx/pptx) are ZIP containers; we cannot tell them
  // apart by signature alone, so they are not accepted by content sniffing.
  // Users can share PDF, text, CSV, and images instead.
  if (looksLikeText(buf)) {
    // Plain text vs CSV is distinguished by the file extension only as a hint;
    // both are text. Callers map to text/plain by default.
    return "text/plain";
  }
  return null;
}

/**
 * Resolve the final, stored MIME type. The sniffed type must be allowed. If the
 * sniffed type is text/plain, the client-declared type is honored only when it
 * is also an allowed text type (text/csv) — anything else is text/plain.
 */
export function resolveStoredMimeType(
  sniffed: string | null,
  declared: string,
): string | null {
  if (!sniffed) return null;
  if (!(ALLOWED_MIME_TYPES as readonly string[]).includes(sniffed)) return null;
  if (sniffed === "text/plain") {
    return declared.split(";")[0]?.trim().toLowerCase() === "text/csv" ? "text/csv" : "text/plain";
  }
  return sniffed;
}
