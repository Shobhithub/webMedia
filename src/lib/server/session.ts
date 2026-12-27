import "server-only";
import { createClient } from "@/lib/supabase/server";

export type AuthResult =
  | { ok: true; userId: string; supabase: NonNullable<ReturnType<typeof createClient>> }
  | { ok: false; status: number; message: string };

/**
 * Derive the caller identity from the server-side session. Never accept a user
 * id from the request body/query for authorization.
 */
export async function requireSession(): Promise<AuthResult> {
  const supabase = createClient();
  if (!supabase) {
    return { ok: false, status: 503, message: "Supabase is not configured. See README → Environment variables." };
  }
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    return { ok: false, status: 401, message: "Your session has expired. Please sign in again." };
  }
  return { ok: true, userId: data.user.id, supabase };
}
