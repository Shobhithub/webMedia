import { AuthShell } from "@/components/shared/auth-shell";
import { SignInForm } from "@/components/auth/auth-forms";

export const metadata = { title: "Sign in — webMedia" };

export default function LoginPage({ searchParams }: { searchParams: { error?: string } }) {
  return (
    <AuthShell title="Sign in" description="Welcome back to your private conversations.">
      {searchParams.error === "link" ? (
        <p role="alert" className="mb-4 rounded-md bg-destructive/10 p-3 text-sm text-destructive">That link is invalid or has expired. Please request a new one.</p>
      ) : null}
      <SignInForm />
    </AuthShell>
  );
}
