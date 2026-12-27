# Supabase setup

1. Create a Supabase project at https://supabase.com.
2. In **Project Settings → API**, copy:
   - Project URL → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon` public key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role` key → `SUPABASE_SERVICE_ROLE_KEY` (server only; never expose)
3. Apply the migrations (in order):

   ```bash
   # If you use the Supabase CLI:
   supabase db push

   # Or paste supabase/migrations/0001_init.sql and 0002_storage.sql into the
   # SQL editor and run them. They are ordered and idempotent-friendly.
   ```

4. Enable **Email** auth provider (Authentication → Providers).
5. (Optional) Enable **Realtime** for the tables already added to the
   `supabase_realtime` publication in `0001_init.sql`.
6. (Optional, dev only) Seed demo data:

   ```bash
   RUN_DEV_SEED=1 node scripts/seed-dev.mjs
   ```

   This script uses the service role and **must never run in production**.

## What the migrations create

- Tables: `profiles`, `conversations`, `conversation_members`, `messages`,
  `message_attachments`, `calls`, `call_participants`.
- Row Level Security on every table, plus a private `attachments` Storage bucket
  with member-scoped read/upload policies.
- `SECURITY DEFINER` helper functions (fixed `search_path`) that re-validate the
  caller for all privileged mutations (create conversation, add/remove members,
  rename, end call, invites, read receipts).
- A trigger that auto-creates a `profiles` row for every new auth user.
- A trigger that bumps `conversations.updated_at` on new messages (drives the
  conversation list ordering).

Typing/presence use Supabase Realtime **channels** (presence + broadcast), so
they do not create permanent database rows. Call signaling state lives in
`calls` / `call_participants`, reconciled via a signature-verified LiveKit
webhook (`/api/livekit/webhook`).
