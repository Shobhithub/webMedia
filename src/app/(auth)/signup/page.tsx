import { AuthShell } from "@/components/shared/auth-shell";
import { SignUpForm } from "@/components/auth/auth-forms";

export const metadata = { title: "Create account — webMedia" };

export default function SignUpPage() {
  return (
    <AuthShell title="Create your account" description="Pick a unique username so people can find you.">
      <SignUpForm />
    </AuthShell>
  );
}
