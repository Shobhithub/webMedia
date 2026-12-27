# webMedia

A private, responsive, real-time messaging web app built with Next.js 14 (App Router), Supabase (Auth, Postgres, Realtime, Storage), and LiveKit (1:1 and group calls).

## Features

- **Accounts**: email/password sign-up, sign-in, sign-out, password reset. Protected pages redirect signed-out visitors to `/login`.
- **Profiles**: unique, lowercase, immutable username (`[a-z0-9_]`, 3–20 chars). Display name and bio are editable. Email is private (never shown to other users).
- **User search**: find people by username or display name. Results never include email addresses.
- **Conversations**: direct messages and group chats with admin/member roles. Role checks run server-side in Postgres (RLS and `SECURITY DEFINER` functions), not only in the UI.
- **Messaging**: sorted conversation list, unread counts, read tracking, paginated history, optimistic send with rollback, duplicate-send prevention, safe plain-text rendering, edit and soft-delete for your own messages.
- **Presence and typing**: Supabase Realtime **private channels** (`conv:<id>`), with no database rows written.
- **Attachments**: private Storage bucket `attachments`, 25 MB default limit, MIME allowlist (no executables, HTML, SVG, or archives), magic-byte sniffing on the server, upload progress, metadata in `message_attachments`, 5-minute signed download URLs issued only after a membership check, and cleanup of orphaned uploads.
- **Calls**: LiveKit 1:1 and group calls (default 8 participants). Tokens are minted server-side from the session identity, scoped to one room, and last 10 minutes. Room names are random (`call-<hex>`). Call state lives in the database, reconciled by a signature-verified LiveKit webhook. Mute, camera, screen share, leave, and end controls. Incoming-call prompt app-wide. Call history in the conversation details panel.
- **Fail-safe setup**: if Supabase or LiveKit is not configured, the app shows a setup state. It never simulates a successful call.

## Stack

| Layer | Tech |
| --- | --- |
| UI | Next.js 14.2 (App Router), React 18, Tailwind CSS, Radix primitives, sonner |
| Auth / DB / Realtime / Storage | Supabase (`@supabase/ssr`, `@supabase/supabase-js`) |
| Calls | `livekit-client` (browser), `livekit-server-sdk` (server tokens and webhooks) |
| Validation | Zod |
| Tests | Vitest (unit), Playwright (end-to-end journey) |

## Repository layout

```
src/app/            App Router pages, server actions (actions/), API routes (api/)
src/components/     UI: chat, calls, layout, auth, profile, ui primitives
src/lib/            Supabase clients, validations, file signature checks, LiveKit helpers, env
supabase/migrations SQL: schema + RLS + functions (0001), storage (0002), realtime (0003)
scripts/seed-dev.mjs  DEV-ONLY seed (refuses production, see below)
tests/unit/         Vitest suites
tests/e2e/          Playwright journey (8 acceptance scenarios)
```

## Local setup

Requirements: Node.js 20+ (tested on 22), npm 10+.

```bash
npm install
cp .env.example .env.local   # then fill in values (never commit .env.local)
npm run dev                  # http://localhost:3000
```

### 1. Supabase

1. Create a Supabase project.
2. Apply the migrations in order (`supabase/migrations/0001_init.sql`, `0002_storage.sql`, `0003_realtime_channels.sql`) with the Supabase CLI (`supabase db push`) or the SQL editor. See `supabase/README.md`.
3. In **Authentication → URL configuration**, set the Site URL to your app URL and add `https://<your-app>/**` (and `http://localhost:3000/**` for local work) to the redirect allow-list.
4. For local development you can turn on **auto-confirm** for email sign-ups. For production keep email confirmation on.
5. Copy the project URL and anon key into `.env.local`. Put the service-role key in `SUPABASE_SERVICE_ROLE_KEY` only for server-side use (webhook, cleanup, dev seed).

Note on realtime policies: `0003_realtime_channels.sql` adds RLS policies on `realtime.messages`. That table is owned by `supabase_realtime_admin`, so the policies must be applied by a role with that ownership if your migration role cannot alter it. If the migration fails on that statement, run the two `create policy` statements from that file in the SQL editor.

### 2. LiveKit (optional, needed only for calls)

1. Create a LiveKit Cloud project (or self-host).
2. Set `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, and `LIVEKIT_WEBHOOK_SECRET` in `.env.local`. Keep the API secret server-only.
3. In LiveKit, add a webhook pointing to `https://<your-app>/api/livekit/webhook`, signed with the same key pair.

Without these variables, the call buttons show "Calls are not set up" and no call is created.

### 3. Dev seed data (optional, clearly labeled)

`scripts/seed-dev.mjs` creates **fake demo accounts and messages for local development only**. It refuses to run in production and requires `RUN_DEV_SEED=1` plus the service-role key. Run with `npm run seed`. Never run it against a real user database.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |
| `npm run lint` | ESLint (`next lint`) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest unit suites (`tests/unit`) |
| `npm run test:e2e` | Playwright journey (needs a running app and a configured Supabase project) |
| `npm run seed` | DEV-ONLY seed script (see above) |
| `npm run db:types` | Regenerate Supabase types (needs the Supabase CLI and a project ref) |

## Testing

- **Unit (`tests/unit`)**: validation schemas, file-signature and MIME checks, LiveKit configuration, model helpers.
- **End-to-end (`tests/e2e/journey.spec.ts`)**: eight scenarios run against a live app and project. Each test creates its own accounts with a unique tag.
  1. Sign up with a unique username and land on `/chats`
  2. Protected pages redirect signed-out visitors to `/login`
  3. A duplicate username (case-insensitive) is rejected
  4. Sign out, then sign back in
  5. Search by username (no email shown), start a direct chat, and deliver a message in real time without a reload
  6. HTML in a message renders as text and does not execute
  7. An executable attachment is rejected by the server
  8. Calls fail safe when LiveKit is not configured

Run it with the app running:

```bash
npm run dev &
npm run test:e2e
```

Set `E2E_BASE_URL` to test a deployed build. Scenario 8 expects LiveKit to be unconfigured in the target environment. If you configure LiveKit there, update that scenario.

## Deployment (Vercel)

1. Import the GitHub repository in Vercel (framework: Next.js; build: `next build`).
2. Add the environment variables from `.env.example` for Production and Preview. Mark `SUPABASE_SERVICE_ROLE_KEY` and `LIVEKIT_API_SECRET` as sensitive. Set `NEXT_PUBLIC_APP_URL` to your Vercel URL.
3. Set the Supabase Site URL and redirect allow-list to the Vercel URL (see step 1.3).
4. Deploy. For calls, also configure the LiveKit webhook (see step 2.3).

## Security notes

- Authorization is enforced in Postgres (RLS and `SECURITY DEFINER` functions with fixed `search_path`), so the anon key is safe to expose.
- Attachments live in a private bucket. Downloads use short-lived signed URLs issued after a membership check. Upload paths embed the conversation and uploader IDs, and storage policies check both.
- Uploads are checked by magic bytes, not the client-provided MIME type. Executables, archives, HTML, and SVG are refused.
- Call tokens are created only for invited, joined participants, last 10 minutes, and are scoped to a single room. The room name is random and never equals the conversation ID.
- LiveKit webhooks are accepted only after signature verification. The webhook route is excluded from the session middleware.
- Secrets never go in the repository. `.env*` files are ignored except `.env.example`.

## Status and limitations

See the project's final report for exactly what was run and verified. In short: typecheck, lint, unit tests, and the production build pass. The Playwright journey is written but was not run against a live project in this environment. Calls have not been exercised against a real LiveKit server.
