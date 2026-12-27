import "server-only";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { publicEnv, serverEnv } from "@/lib/env";

/**
 * SERVICE-ROLE client. Bypasses RLS. Use ONLY for trusted server work that has
 * no user session (LiveKit webhook reconciliation, orphan cleanup). Never import
 * this into client code (the `server-only` import enforces that at build time).
 */
export function createAdminClient() {
  if (!publicEnv.supabaseUrl || !serverEnv.serviceRoleKey) return null;
  return createSupabaseClient<Database>(publicEnv.supabaseUrl, serverEnv.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
