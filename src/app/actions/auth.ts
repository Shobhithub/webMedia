"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import {
  signInSchema,
  signUpSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from "@/lib/validations";
import { firstIssue } from "@/lib/server/api";

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

const GENERIC_AUTH_ERROR = "Email or password is incorrect.";

function notConfigured(): ActionResult {
  return { ok: false, error: "Supabase is not configured yet. See the setup notes on this page." };
}

function appOrigin(): string {
  if (publicEnv.appUrl) return publicEnv.appUrl.replace(/\/$/, "");
  const h = headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? "http";
  return `${proto}://${host}`;
}

export async function signUpAction(input: unknown): Promise<ActionResult> {
  const parsed = signUpSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const supabase = createClient();
  if (!supabase) return notConfigured();

  const { data: available, error: availErr } = await supabase.rpc("username_available", {
    p_username: parsed.data.username,
  });
  if (availErr) return { ok: false, error: "Could not check username right now. Please try again." };
  if (!available) return { ok: false, error: "That username is already taken." };

  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      emailRedirectTo: `${appOrigin()}/auth/callback?next=/chats`,
      data: { username: parsed.data.username, display_name: parsed.data.displayName },
    },
  });
  if (error) {
    if (/already registered|already been registered/i.test(error.message)) {
      return { ok: false, error: "An account with that email already exists. Try signing in." };
    }
    if (/password/i.test(error.message)) return { ok: false, error: error.message };
    return { ok: false, error: "Sign-up failed. Please check your details and try again." };
  }
  if (data.session) redirect("/chats");
  return { ok: true, message: "Check your email to confirm your account, then sign in." };
}

export async function signInAction(input: unknown): Promise<ActionResult> {
  const parsed = signInSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const supabase = createClient();
  if (!supabase) return notConfigured();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    if (/confirm/i.test(error.message)) {
      return { ok: false, error: "Please confirm your email address before signing in." };
    }
    return { ok: false, error: GENERIC_AUTH_ERROR };
  }
  redirect("/chats");
}

export async function signOutAction(): Promise<void> {
  const supabase = createClient();
  if (supabase) await supabase.auth.signOut();
  redirect("/login");
}

export async function requestPasswordResetAction(input: unknown): Promise<ActionResult> {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const supabase = createClient();
  if (!supabase) return notConfigured();
  // Always report success so the response does not reveal which emails exist.
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${appOrigin()}/auth/callback?next=/reset-password`,
  });
  return { ok: true, message: "If an account exists for that email, a reset link is on its way." };
}

export async function updatePasswordAction(input: unknown): Promise<ActionResult> {
  const parsed = resetPasswordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const supabase = createClient();
  if (!supabase) return notConfigured();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { ok: false, error: "Could not update password. Request a new reset link." };
  redirect("/chats");
}
