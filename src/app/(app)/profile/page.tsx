import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ProfileForm } from "@/components/profile/profile-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Profile — webMedia" };

export default async function ProfilePage() {
  const supabase = createClient()!;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("username, display_name, bio").eq("id", user.id).maybeSingle();
  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mx-auto max-w-xl">
        <h1 className="mb-6 text-xl font-semibold">Your profile</h1>
        <ProfileForm
          username={profile?.username ?? ""}
          email={user.email ?? ""}
          initialDisplayName={profile?.display_name ?? ""}
          initialBio={profile?.bio ?? ""}
        />
      </div>
    </div>
  );
}
