/**
 * Centralized, server/client-safe environment + feature detection.
 *
 * IMPORTANT: only NEXT_PUBLIC_* values are available in the browser. The
 * service-role key and LiveKit secret are intentionally absent here so they
 * can never be bundled into client code.
 */

function readInt(value: string | undefined, fallback: number): number {
  const n = Number.parseInt(value ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export const publicEnv = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
  appUrl: process.env.NEXT_PUBLIC_APP_URL ?? "",
  maxUploadBytes: readInt(
    process.env.NEXT_PUBLIC_MAX_UPLOAD_BYTES,
    25 * 1024 * 1024,
  ),
  maxCallParticipants: readInt(process.env.NEXT_PUBLIC_MAX_CALL_PARTICIPANTS, 8),
};

export const serverEnv = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
  serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  livekitUrl: process.env.LIVEKIT_URL ?? "",
  livekitApiKey: process.env.LIVEKIT_API_KEY ?? "",
  livekitApiSecret: process.env.LIVEKIT_API_SECRET ?? "",
  livekitWebhookSecret: process.env.LIVEKIT_WEBHOOK_SECRET ?? "",
  maxCallParticipants: readInt(process.env.MAX_CALL_PARTICIPANTS, 8),
};

export function isSupabaseConfigured(): boolean {
  return Boolean(publicEnv.supabaseUrl && publicEnv.supabaseAnonKey);
}

/** True only when all server-side LiveKit credentials are present. */
export function isLiveKitConfigured(): boolean {
  return Boolean(
    serverEnv.livekitUrl &&
      serverEnv.livekitApiKey &&
      serverEnv.livekitApiSecret,
  );
}

export function requireSupabase(): { url: string; anonKey: string } {
  if (!isSupabaseConfigured()) {
    throw new Error(
      "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.",
    );
  }
  return { url: publicEnv.supabaseUrl, anonKey: publicEnv.supabaseAnonKey };
}
