import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isLiveKitConfigured, isSupabaseConfigured } from "@/lib/env";
import { listConversationsForUser } from "@/lib/data/conversations";
import { AppShell } from "@/components/layout/app-shell";
import { SetupRequired } from "@/components/shared/setup-required";

export const dynamic = "force-dynamic";

/** Every page under (app) requires a session. Checked on the server, not just in the UI. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!isSupabaseConfigured()) {
    return (
      <main className="flex min-h-dvh items-center justify-center p-4">
        <SetupRequired title="Supabase is not configured" items={["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"]} />
      </main>
    );
  }
  const supabase = createClient()!;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("username, display_name")
    .eq("id", user.id)
    .maybeSingle();
  const conversations = await listConversationsForUser(supabase, user.id);

  return (
    <AppShell
      me={{ id: user.id, username: profile?.username ?? "me", displayName: profile?.display_name ?? "Me" }}
      conversations={conversations}
      livekitReady={isLiveKitConfigured()}
    >
      {children}
    </AppShell>
  );
}
