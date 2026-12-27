import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { Database } from "@/lib/supabase/database.types";
import { publicEnv, isSupabaseConfigured } from "@/lib/env";

/**
 * Server Supabase client bound to the user's session cookie. All permission
 * checks are enforced by Postgres RLS, exactly as in the browser. Returns null
 * when Supabase is not configured (callers surface a setup state).
 *
 * NOTE: This uses `cookies()` from next/headers which is synchronous in the
 * installed Next 14 App Router. Do not use this outside a Server Component,
 * Route Handler, or Server Action.
 */
export function createClient() {
  if (!isSupabaseConfigured()) return null;
  const cookieStore = cookies();

  return createServerClient<Database>(
    publicEnv.supabaseUrl,
    publicEnv.supabaseAnonKey,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // The `setAll` method was called from a Server Component; this can
            // happen during revalidation. The middleware refreshes the session.
          }
        },
      },
    },
  );
}

/** Returns the current user or null (does not throw on missing session). */
export async function getCurrentUser() {
  const supabase = createClient();
  if (!supabase) return null;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}
