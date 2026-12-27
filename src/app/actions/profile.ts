"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/server/session";
import { safeDbMessage, firstIssue } from "@/lib/server/api";
import { updateProfileSchema } from "@/lib/validations";
import type { Result } from "@/app/actions/conversations";

/**
 * Update the caller's own profile. Username is intentionally immutable here
 * (it is the unique handle used by others to find you). Only display name and
 * bio are editable; email is never stored in profiles.
 */
export async function updateProfileAction(input: unknown): Promise<Result> {
  const parsed = updateProfileSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const session = await requireSession();
  if (!session.ok) return { ok: false, error: session.message };
  const { error } = await session.supabase
    .from("profiles")
    .update({
      display_name: parsed.data.displayName,
      bio: parsed.data.bio ? parsed.data.bio : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", session.userId);
  if (error) return { ok: false, error: safeDbMessage(error.message) };
  revalidatePath("/", "layout");
  return { ok: true };
}
