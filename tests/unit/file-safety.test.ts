import { describe, it, expect } from "vitest";
import { detectMimeType, resolveStoredMimeType } from "@/lib/server/file-signature";
import { isAllowedMimeType, attachmentKind, sanitizeFileName, buildStoragePath, conversationIdFromPath, uploaderIdFromPath, generateRoomName, ALLOWED_MIME_TYPES } from "@/lib/constants";

const bytes = (...xs: number[]) => new Uint8Array(xs);
const ascii = (s: string) => new TextEncoder().encode(s);

describe("content sniffing", () => {
  it("recognizes common images, PDF and audio by signature", () => {
    expect(detectMimeType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(detectMimeType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png");
    expect(detectMimeType(ascii("GIF89a....."))).toBe("image/gif");
    expect(detectMimeType(ascii("%PDF-1.7\n"))).toBe("application/pdf");
    expect(detectMimeType(ascii("OggS\0\0"))).toBe("audio/ogg");
  });
  it("detects MP4 via the ftyp box", () => {
    const mp4 = new Uint8Array([0, 0, 0, 0x18, ...ascii("ftypisom"), 0, 0, 0, 0]);
    expect(detectMimeType(mp4)).toBe("video/mp4");
  });
  it("rejects executables (PE, ELF, Mach-O) and scripts", () => {
    expect(detectMimeType(ascii("MZ\x90\x00"))).toBeNull();
    expect(detectMimeType(bytes(0x7f, 0x45, 0x4c, 0x46))).toBeNull();
    expect(detectMimeType(bytes(0xcf, 0xfa, 0xed, 0xfe))).toBeNull();
    expect(detectMimeType(ascii("MZ\x90\x00\x03\x00"))).toBeNull();
    expect(detectMimeType(ascii("PK\x03\x04rest"))).toBeNull(); // zip/docx containers are not accepted
  });
  it("treats HTML disguised as text as text/plain, never text/html", () => {
    const sniffed = detectMimeType(ascii("<html><script>alert(1)</script></html>"));
    expect(sniffed).toBe("text/plain");
    expect(resolveStoredMimeType(sniffed, "text/html")).toBe("text/plain");
  });
  it("rejects plain-text-looking data containing control bytes (e.g. shell payloads with NULs)", () => {
    expect(detectMimeType(ascii("hello\u0001world"))).toBeNull();
  });
  it("rejects binary data that matches no allowed signature", () => {
    expect(detectMimeType(bytes(0x00, 0x01, 0x02, 0xff, 0xfe))).toBeNull();
  });
  it("never trusts the browser type: a PNG declared as exe is stored as image/png", () => {
    const sniffed = detectMimeType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a));
    expect(resolveStoredMimeType(sniffed, "application/x-msdownload")).toBe("image/png");
  });
  it("only stores allowlisted types", () => {
    expect(resolveStoredMimeType(null, "image/png")).toBeNull();
  });
});

describe("MIME allowlist", () => {
  it("excludes executables, HTML, SVG, archives and scripts", () => {
    for (const t of ["text/html", "application/xhtml+xml", "image/svg+xml", "application/javascript", "application/x-msdownload", "application/zip", "application/x-sh", "application/octet-stream"]) {
      expect(isAllowedMimeType(t)).toBe(false);
      expect(ALLOWED_MIME_TYPES).not.toContain(t);
    }
  });
  it("accepts parameters on allowed types", () => {
    expect(isAllowedMimeType("text/plain; charset=utf-8")).toBe(true);
  });
  it("classifies attachment kinds", () => {
    expect(attachmentKind("image/png")).toBe("image");
    expect(attachmentKind("video/mp4")).toBe("video");
    expect(attachmentKind("audio/mpeg")).toBe("audio");
    expect(attachmentKind("application/pdf")).toBe("file");
  });
});

describe("storage paths", () => {
  const conv = "123e4567-e89b-42d3-a456-426614174000";
  const uploader = "223e4567-e89b-42d3-a456-426614174000";
  it("builds conversations/{conv}/{uploader}/... and parses both ids back", () => {
    const p = buildStoragePath(conv, uploader, "my report.pdf");
    expect(p.startsWith(`conversations/${conv}/${uploader}/`)).toBe(true);
    expect(conversationIdFromPath(p)).toBe(conv);
    expect(uploaderIdFromPath(p)).toBe(uploader);
  });
  it("sanitizes traversal and control characters from file names", () => {
    expect(sanitizeFileName("../../etc/passwd")).toBe("passwd");
    expect(sanitizeFileName("we ird<>\u0000name.png")).toBe("we_ird_name.png");
    expect(sanitizeFileName("")).toBe("file");
    expect(sanitizeFileName("x".repeat(300)).length).toBe(120);
  });
  it("rejects client-supplied paths that are not conversation-shaped", () => {
    expect(conversationIdFromPath("other/secret.txt")).toBeNull();
    expect(conversationIdFromPath("conversations/not-a-uuid/x/y")).toBeNull();
  });
  it("generates unpredictable, opaque room names not derived from the conversation id", () => {
    const conv = "123e4567-e89b-42d3-a456-426614174000";
    const a = generateRoomName(conv);
    const b = generateRoomName(conv);
    expect(a).toMatch(/^call-[0-9a-f]{32}$/);
    expect(a).not.toContain(conv);
    expect(a).not.toBe(b);
  });
});
