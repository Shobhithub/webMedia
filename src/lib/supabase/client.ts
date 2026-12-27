import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/lib/supabase/database.types";
import { publicEnv, isSupabaseConfigured } from "@/lib/env";

/**
 * Browser Supabase client (uses the anon key; RLS enforces all permissions).
 * Returns null when Supabase is not configured so the UI can render a setup
 * state instead of crashing.
 */
export function createClient() {
  if (!isSupabaseConfigured()) return null;
  return createBrowserClient<Database>(
    publicEnv.supabaseUrl,
    publicEnv.supabaseAnonKey,
  );
}

/** Call inside a client component that must have a live client. */
export function getClientOrThrow() {
  const client = createClient();
  if (!client) {
    throw new Error("Supabase client is not available.");
  }
  return client;
}
