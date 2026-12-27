import { describe, it, expect } from "vitest";
import {
  usernameSchema,
  signUpSchema,
  signInSchema,
  createGroupSchema,
  sendMessageSchema,
  attachmentMetaSchema,
  callStartSchema,
  callActionSchema,
  updateProfileSchema,
} from "@/lib/validations";

const uuid = "123e4567-e89b-42d3-a456-426614174000";

describe("usernameSchema", () => {
  it("normalizes to lowercase and trims", () => {
    expect(usernameSchema.parse("  Alice_01 ")).toBe("alice_01");
  });
  it("rejects too short, too long, and disallowed characters", () => {
    expect(usernameSchema.safeParse("ab").success).toBe(false);
    expect(usernameSchema.safeParse("a".repeat(21)).success).toBe(false);
    expect(usernameSchema.safeParse("bad name").success).toBe(false);
    expect(usernameSchema.safeParse("dots.not.ok").success).toBe(false);
    expect(usernameSchema.safeParse("<script>").success).toBe(false);
  });
});

describe("signUpSchema / signInSchema", () => {
  const base = { email: "A@Example.com", password: "longenough", username: "alice", displayName: "Alice" };
  it("accepts a valid sign-up and lowercases the email", () => {
    expect(signUpSchema.parse(base).email).toBe("a@example.com");
  });
  it("rejects short passwords and invalid emails", () => {
    expect(signUpSchema.safeParse({ ...base, password: "short" }).success).toBe(false);
    expect(signUpSchema.safeParse({ ...base, email: "not-an-email" }).success).toBe(false);
  });
  it("requires a password on sign-in", () => {
    expect(signInSchema.safeParse({ email: "a@b.co", password: "" }).success).toBe(false);
  });
});

describe("createGroupSchema", () => {
  it("requires a name and at least one member", () => {
    expect(createGroupSchema.safeParse({ name: "", memberUsernames: ["bob"] }).success).toBe(false);
    expect(createGroupSchema.safeParse({ name: "Team", memberUsernames: [] }).success).toBe(false);
    expect(createGroupSchema.safeParse({ name: "Team", memberUsernames: ["bob"] }).success).toBe(true);
  });
  it("caps membership size", () => {
    const many = Array.from({ length: 51 }, (_, i) => `user${i}`);
    expect(createGroupSchema.safeParse({ name: "Big", memberUsernames: many }).success).toBe(false);
  });
});

describe("message validation", () => {
  it("trims and rejects empty or oversized text", () => {
    expect(sendMessageSchema.parse({ conversationId: uuid, content: "  hi  " }).content).toBe("hi");
    expect(sendMessageSchema.safeParse({ conversationId: uuid, content: "   " }).success).toBe(false);
    expect(sendMessageSchema.safeParse({ conversationId: uuid, content: "x".repeat(4001) }).success).toBe(false);
  });
  it("requires UUID conversation ids", () => {
    expect(sendMessageSchema.safeParse({ conversationId: "abc", content: "hi" }).success).toBe(false);
  });
});

describe("attachmentMetaSchema", () => {
  const base = { conversationId: uuid, fileName: "photo.png", contentType: "image/png", sizeBytes: 1024 };
  it("accepts allowed types within the size limit", () => {
    expect(attachmentMetaSchema.safeParse(base).success).toBe(true);
  });
  it("rejects executables, HTML, SVG and archives by declared type", () => {
    for (const ct of ["application/x-msdownload", "text/html", "image/svg+xml", "application/zip", "application/x-sh"]) {
      expect(attachmentMetaSchema.safeParse({ ...base, contentType: ct }).success).toBe(false);
    }
  });
  it("rejects files over 25 MB", () => {
    expect(attachmentMetaSchema.safeParse({ ...base, sizeBytes: 26 * 1024 * 1024 }).success).toBe(false);
  });
});

describe("call validation", () => {
  it("accepts audio/video starts and known actions only", () => {
    expect(callStartSchema.safeParse({ conversationId: uuid, type: "video" }).success).toBe(true);
    expect(callStartSchema.safeParse({ conversationId: uuid, type: "screen" }).success).toBe(false);
    expect(callActionSchema.safeParse({ callId: uuid, action: "join" }).success).toBe(true);
    expect(callActionSchema.safeParse({ callId: uuid, action: "hack" }).success).toBe(false);
  });
});

describe("updateProfileSchema", () => {
  it("validates display name and bio length", () => {
    expect(updateProfileSchema.safeParse({ displayName: "", bio: "" }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ displayName: "Ann", bio: "x".repeat(281) }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ displayName: "Ann", bio: "" }).success).toBe(true);
  });
});
