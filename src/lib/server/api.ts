import { NextResponse } from "next/server";
import type { ZodSchema, ZodError } from "zod";

export function jsonError(status: number, message: string, extra?: Record<string, unknown>) {
  return NextResponse.json({ error: message, ...extra }, { status });
}

/** Human-readable first issue from a Zod error. */
export function firstIssue(err: ZodError): string {
  return err.issues[0]?.message ?? "Invalid input.";
}

export function parseBody<T>(schema: ZodSchema<T>, data: unknown): { ok: true; data: T } | { ok: false; message: string } {
  const r = schema.safeParse(data);
  if (r.success) return { ok: true, data: r.data };
  return { ok: false, message: firstIssue(r.error) };
}

/** Map a Postgres/PostgREST error to a safe user message (no SQL text leaked). */
export function safeDbMessage(message: string | undefined | null): string {
  const m = message ?? "";
  if (m.includes("Only group admins")) return "Only group admins can do that.";
  if (m.includes("not a member") || m.includes("Not a member") || m.includes("Caller is not a member")) {
    return "You are not a member of this conversation.";
  }
  if (m.includes("Only group conversations")) return "This action only applies to group conversations.";
  if (m.includes("duplicate key")) return "That already exists.";
  if (m.includes("row-level security")) return "You do not have permission to do that.";
  if (m.includes("JWT") || m.includes("Not authenticated")) return "Your session has expired. Please sign in again.";
  return "Something went wrong. Please try again.";
}
