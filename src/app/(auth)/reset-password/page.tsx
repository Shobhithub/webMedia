import { AuthShell } from "@/components/shared/auth-shell";
import { ResetPasswordForm } from "@/components/auth/auth-forms";

export const metadata = { title: "Choose a new password — webMedia" };

export default function ResetPasswordPage() {
  return (
    <AuthShell title="Choose a new password" description="Open this page from the link in your email.">
      <ResetPasswordForm />
    </AuthShell>
  );
}
