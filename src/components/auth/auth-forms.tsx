"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/shared/form-field";
import { signInAction, signUpAction, requestPasswordResetAction, updatePasswordAction, type ActionResult } from "@/app/actions/auth";

function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const run = (fn: () => Promise<ActionResult>) =>
    start(async () => {
      setError(null);
      setMessage(null);
      const res = await fn();
      if (!res.ok) setError(res.error);
      else setMessage(res.message ?? null);
    });
  return { pending, error, message, run };
}

function Feedback({ error, message }: { error: string | null; message: string | null }) {
  return (
    <>
      {error ? <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{error}</p> : null}
      {message ? <p role="status" className="rounded-md bg-emerald-500/10 p-3 text-sm text-emerald-700 dark:text-emerald-300">{message}</p> : null}
    </>
  );
}

export function SignInForm() {
  const { pending, error, message, run } = useAction();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        run(() => signInAction({ email, password }));
      }}
    >
      <FormField id="email" label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      <FormField id="password" label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      <Feedback error={error} message={message} />
      <Button type="submit" className="w-full" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</Button>
      <div className="flex justify-between text-sm">
        <Link href="/forgot-password" className="text-primary underline-offset-4 hover:underline">Forgot password?</Link>
        <Link href="/signup" className="text-primary underline-offset-4 hover:underline">Create account</Link>
      </div>
    </form>
  );
}

export function SignUpForm() {
  const { pending, error, message, run } = useAction();
  const [v, setV] = useState({ displayName: "", username: "", email: "", password: "" });
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV((s) => ({ ...s, [k]: e.target.value }));
  return (
    <form className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); run(() => signUpAction(v)); }}>
      <FormField id="displayName" label="Display name" autoComplete="name" value={v.displayName} onChange={set("displayName")} required maxLength={50} />
      <FormField id="username" label="Username" autoComplete="username" value={v.username} onChange={set("username")} required minLength={3} maxLength={20} hint="3–20 characters: lowercase letters, numbers, underscore." />
      <FormField id="email" label="Email" type="email" autoComplete="email" value={v.email} onChange={set("email")} required />
      <FormField id="password" label="Password" type="password" autoComplete="new-password" value={v.password} onChange={set("password")} required minLength={8} hint="At least 8 characters." />
      <Feedback error={error} message={message} />
      <Button type="submit" className="w-full" disabled={pending}>{pending ? "Creating account…" : "Create account"}</Button>
      <p className="text-center text-sm">Already have an account? <Link href="/login" className="text-primary underline-offset-4 hover:underline">Sign in</Link></p>
    </form>
  );
}

export function ForgotPasswordForm() {
  const { pending, error, message, run } = useAction();
  const [email, setEmail] = useState("");
  return (
    <form className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); run(() => requestPasswordResetAction({ email })); }}>
      <FormField id="email" label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      <Feedback error={error} message={message} />
      <Button type="submit" className="w-full" disabled={pending}>{pending ? "Sending…" : "Send reset link"}</Button>
      <p className="text-center text-sm"><Link href="/login" className="text-primary underline-offset-4 hover:underline">Back to sign in</Link></p>
    </form>
  );
}

export function ResetPasswordForm() {
  const { pending, error, message, run } = useAction();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const mismatch = confirm.length > 0 && confirm !== password;
  return (
    <form className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); if (!mismatch) run(() => updatePasswordAction({ password })); }}>
      <FormField id="password" label="New password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} />
      <FormField id="confirm" label="Confirm new password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required error={mismatch ? "Passwords do not match." : null} />
      <Feedback error={error} message={message} />
      <Button type="submit" className="w-full" disabled={pending || mismatch}>{pending ? "Saving…" : "Set new password"}</Button>
    </form>
  );
}
