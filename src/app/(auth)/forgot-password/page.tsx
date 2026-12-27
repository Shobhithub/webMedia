import { AuthShell } from "@/components/shared/auth-shell";
import { ForgotPasswordForm } from "@/components/auth/auth-forms";

export const metadata = { title: "Reset password — webMedia" };

export default function ForgotPasswordPage() {
  return (
    <AuthShell title="Forgot your password?" description="We will email you a secure link to choose a new one.">
      <ForgotPasswordForm />
    </AuthShell>
  );
}
