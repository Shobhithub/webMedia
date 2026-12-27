"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/shared/form-field";
import { updateProfileAction } from "@/app/actions/profile";
import { MAX_BIO_LENGTH, MAX_DISPLAY_NAME_LENGTH } from "@/lib/constants";
import { displayNameSchema, bioSchema } from "@/lib/validations";

export function ProfileForm({ username, email, initialDisplayName, initialBio }: { username: string; email: string; initialDisplayName: string; initialBio: string }) {
  const [displayName, setDisplayName] = useState(initialDisplayName);
  const [bio, setBio] = useState(initialBio);
  const [errors, setErrors] = useState<{ displayName?: string; bio?: string }>({});
  const [pending, start] = useTransition();

  function save(e: React.FormEvent) {
    e.preventDefault();
    const dn = displayNameSchema.safeParse(displayName);
    const bi = bioSchema.safeParse(bio);
    const next: typeof errors = {};
    if (!dn.success) next.displayName = dn.error.issues[0]?.message;
    if (!bi.success) next.bio = bi.error.issues[0]?.message;
    setErrors(next);
    if (next.displayName || next.bio) return;
    start(async () => {
      const res = await updateProfileAction({ displayName, bio });
      if (res.ok) toast.success("Profile saved.");
      else toast.error(res.error);
    });
  }

  return (
    <form className="space-y-5" onSubmit={save} noValidate>
      <FormField id="username" label="Username" value={username} readOnly disabled hint="Usernames are permanent so people can find you reliably." />
      <FormField id="email" label="Email (private — only you can see this)" value={email} readOnly disabled />
      <FormField id="displayName" label="Display name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={MAX_DISPLAY_NAME_LENGTH} required error={errors.displayName} />
      <div className="space-y-1.5">
        <label htmlFor="bio" className="text-sm font-medium">About you (optional)</label>
        <textarea
          id="bio"
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          maxLength={MAX_BIO_LENGTH}
          rows={3}
          aria-invalid={Boolean(errors.bio)}
          aria-describedby={errors.bio ? "bio-error" : undefined}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <p className="text-right text-xs text-muted-foreground">{bio.length}/{MAX_BIO_LENGTH}</p>
        {errors.bio ? <p id="bio-error" role="alert" className="text-xs text-destructive">{errors.bio}</p> : null}
      </div>
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save profile"}</Button>
    </form>
  );
}
