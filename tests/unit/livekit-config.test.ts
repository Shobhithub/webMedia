import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

/**
 * Fail-safe configuration: calling must report "not configured" rather than
 * pretending to work when LiveKit credentials are missing.
 */
describe("feature detection", () => {
  const saved = { ...process.env };
  beforeEach(() => {
    vi.resetModules();
  });
  afterEach(() => {
    process.env = { ...saved };
  });

  it("reports LiveKit as unconfigured when any server credential is missing", async () => {
    process.env.LIVEKIT_URL = "wss://example.livekit.cloud";
    process.env.LIVEKIT_API_KEY = "key";
    delete process.env.LIVEKIT_API_SECRET;
    const env = await import("@/lib/env");
    expect(env.isLiveKitConfigured()).toBe(false);
  });

  it("reports LiveKit as configured only with URL, key and secret", async () => {
    process.env.LIVEKIT_URL = "wss://example.livekit.cloud";
    process.env.LIVEKIT_API_KEY = "key";
    process.env.LIVEKIT_API_SECRET = "secret";
    const env = await import("@/lib/env");
    expect(env.isLiveKitConfigured()).toBe(true);
  });

  it("never exposes server secrets through the public env object", async () => {
    process.env.LIVEKIT_API_SECRET = "very-secret";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-secret";
    const env = await import("@/lib/env");
    expect(JSON.stringify(env.publicEnv)).not.toContain("very-secret");
    expect(JSON.stringify(env.publicEnv)).not.toContain("service-role-secret");
  });

  it("defaults: 25 MB upload limit and 8 call participants", async () => {
    delete process.env.NEXT_PUBLIC_MAX_UPLOAD_BYTES;
    delete process.env.NEXT_PUBLIC_MAX_CALL_PARTICIPANTS;
    const env = await import("@/lib/env");
    expect(env.publicEnv.maxUploadBytes).toBe(25 * 1024 * 1024);
    expect(env.publicEnv.maxCallParticipants).toBe(8);
  });
});
