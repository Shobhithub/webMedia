import { describe, it, expect } from "vitest";
import { deriveConversationTitle, toAttachmentViews } from "@/lib/models";
import { initials, cn } from "@/lib/utils";
import { parseUsernames } from "@/lib/usernames";
import { isUuid } from "@/lib/constants";

const alice = { id: "a", display_name: "Alice", avatar_url: null };
const bob = { id: "b", display_name: "Bob", avatar_url: null };

describe("deriveConversationTitle", () => {
  it("shows the other participant's name for direct chats", () => {
    expect(deriveConversationTitle("direct", null, [alice, bob], "a").title).toBe("Bob");
    expect(deriveConversationTitle("direct", null, [alice, bob], "b").title).toBe("Alice");
  });
  it("uses the group name for groups and a fallback when unnamed", () => {
    expect(deriveConversationTitle("group", "Crew", [alice, bob], "a").title).toBe("Crew");
    expect(deriveConversationTitle("group", null, [alice, bob], "a").title).toBe("Group chat");
  });
});

describe("toAttachmentViews", () => {
  it("accepts an array, a single row, or null", () => {
    const row = { id: "x", file_name: "a.png", content_type: "image/png", size_bytes: "12", width: null, height: null };
    expect(toAttachmentViews([row])[0]?.kind).toBe("image");
    expect(toAttachmentViews(row)[0]?.size_bytes).toBe(12);
    expect(toAttachmentViews(null)).toEqual([]);
  });
});

describe("utils", () => {
  it("builds initials", () => {
    expect(initials("alice bob")).toBe("AB");
    expect(initials("  carol ")).toBe("C");
  });
  it("merges class names", () => {
    expect(cn("p-2", false && "x", "p-4")).toBe("p-4");
  });
  it("parses and normalizes usernames from free text", () => {
    expect(parseUsernames("@Alice, bob  CAROL,,alice")).toEqual(["alice", "bob", "carol"]);
  });
  it("validates UUIDs", () => {
    expect(isUuid("123e4567-e89b-42d3-a456-426614174000")).toBe(true);
    expect(isUuid("nope")).toBe(false);
  });
});
