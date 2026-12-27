#!/usr/bin/env node
/**
 * ============================================================================
 *  DEV-ONLY seed script. DO NOT RUN AGAINST PRODUCTION.
 * ============================================================================
 *  This script creates a few demo accounts, a direct conversation, a group,
 *  and a couple of example messages so you can click through the app locally.
 *
 *  It uses the SERVICE ROLE key and therefore BYPASSES Row Level Security. It
 *  must NEVER run in production. It is guarded by RUN_DEV_SEED=1 and refuses
 *  to run when NODE_ENV=production. Nothing here runs automatically.
 *
 *  Usage:
 *    1. Put a SUPABASE_SERVICE_ROLE_KEY and NEXT_PUBLIC_SUPABASE_URL in your
 *       environment (e.g. in .env.local — but keep that file out of git).
 *    2. RUN_DEV_SEED=1 node scripts/seed-dev.mjs
 * ============================================================================
 */
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

function fail(msg) {
  console.error(`\n❌ ${msg}\n`);
  process.exit(1);
}

if (process.env.NODE_ENV === "production") {
  fail("Refusing to seed in a production environment (NODE_ENV=production).");
}
if (process.env.RUN_DEV_SEED !== "1") {
  fail(
    "This is a DEV-ONLY seed. Re-run with RUN_DEV_SEED=1 to acknowledge the risks.",
  );
}
if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  fail(
    "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY. Provide them in your environment (not committed).",
  );
}

console.warn(
  "\n⚠️  DEV-ONLY SEED SCRIPT — creates fake demo users/messages using the service role.\n" +
    "    Never run this against a production Supabase project.\n",
);

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const DEMO_USERS = [
  {
    email: "alice@webmedia.dev",
    password: "password123",
    username: "alice",
    display_name: "Alice Demo",
    bio: "Likes secure chats.",
  },
  {
    email: "bob@webmedia.dev",
    password: "password123",
    username: "bob",
    display_name: "Bob Demo",
    bio: "Calls from anywhere.",
  },
  {
    email: "carol@webmedia.dev",
    password: "password123",
    username: "carol",
    display_name: "Carol Demo",
    bio: "Group chat enthusiast.",
  },
];

async function ensureUser(u) {
  // Try to create; if exists, update.
  const { data: created, error: createErr } = await admin.auth.admin.createUser(
    {
      email: u.email,
      password: u.password,
      email_confirm: true,
      user_metadata: { username: u.username, display_name: u.display_name },
    },
  );
  let id = created?.user?.id;
  if (!id) {
    const { data: list } = await admin.auth.admin.listUsers();
    id = list?.users?.find((x) => x.email === u.email)?.id;
  }
  if (!id) fail(`Could not create or find user ${u.email}: ${createErr?.message}`);
  const { error: profErr } = await admin.from("profiles").upsert({
    id,
    username: u.username,
    display_name: u.display_name,
    bio: u.bio,
  });
  if (profErr) fail(`Profile upsert failed for ${u.username}: ${profErr.message}`);
  console.log(`• User ready: ${u.username} (${id})`);
  return id;
}

async function main() {
  const ids = {};
  for (const u of DEMO_USERS) ids[u.username] = await ensureUser(u);

  // Direct conversation: alice <-> bob
  const { data: directId, error: dErr } = await admin.rpc(
    "create_conversation",
    { p_type: "direct", p_member_ids: [ids.alice, ids.bob] },
  );
  if (dErr) fail(`create direct conversation: ${dErr.message}`);
  await admin.from("messages").insert({
    conversation_id: directId,
    sender_id: ids.alice,
    content: "Hey Bob, this is a seeded demo message. 🔒",
  });
  await admin.from("messages").insert({
    conversation_id: directId,
    sender_id: ids.bob,
    content: "Nice! Encrypted in transit and at rest via Supabase.",
  });
  console.log(`• Direct conversation created: ${directId}`);

  // Group: alice, bob, carol
  const { data: groupId, error: gErr } = await admin.rpc(
    "create_conversation",
    {
      p_type: "group",
      p_name: "Demo Crew",
      p_member_ids: [ids.alice, ids.bob, ids.carol],
    },
  );
  if (gErr) fail(`create group: ${gErr.message}`);
  await admin.from("messages").insert({
    conversation_id: groupId,
    sender_id: ids.alice,
    content: "Welcome to the Demo Crew group!",
  });
  console.log(`• Group conversation created: ${groupId}`);

  console.log(
    "\n✅ Seed complete. Sign in with alice@webmedia.dev / password123 etc.\n",
  );
}

main().catch((e) => fail(e?.message ?? String(e)));
