-- =============================================================================
-- webMedia — initial schema, RLS, and server-side helper functions
-- =============================================================================
-- All permission checks happen in the database (RLS) and in these
-- SECURITY DEFINER helpers (which fix search_path and re-validate the caller).
-- Direct INSERT/UPDATE/DELETE on conversation/member data is denied; mutation
-- happens ONLY through the functions below or through member-scoped policies.
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------

create table if not exists public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  username      text not null unique,
  display_name  text not null,
  avatar_url    text,
  bio           text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists public.conversations (
  id          uuid primary key default gen_random_uuid(),
  type        text not null check (type in ('direct', 'group')),
  name        text,
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id         uuid not null references auth.users (id) on delete cascade,
  role            text not null default 'member' check (role in ('member', 'admin')),
  joined_at       timestamptz not null default now(),
  last_read_at    timestamptz,
  left_at         timestamptz,
  primary key (conversation_id, user_id)
);

create table if not exists public.messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id       uuid not null references auth.users (id) on delete cascade,
  content         text not null,
  created_at      timestamptz not null default now(),
  edited_at       timestamptz,
  deleted_at      timestamptz
);

create table if not exists public.message_attachments (
  id           uuid primary key default gen_random_uuid(),
  message_id   uuid not null references public.messages (id) on delete cascade,
  uploader_id  uuid not null references auth.users (id) on delete cascade,
  file_name    text not null,
  content_type text not null,
  size_bytes   bigint not null,
  storage_path text not null,
  width        integer,
  height       integer,
  created_at   timestamptz not null default now()
);

create table if not exists public.calls (
  id             uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  type           text not null check (type in ('audio', 'video')),
  status         text not null default 'pending' check (status in ('pending', 'active', 'ended', 'missed')),
  started_by     uuid not null references auth.users (id) on delete cascade,
  room_name      text not null unique,
  created_at     timestamptz not null default now(),
  ended_at       timestamptz
);

create table if not exists public.call_participants (
  call_id    uuid not null references public.calls (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  status     text not null default 'invited' check (status in ('invited', 'joined', 'left', 'declined', 'missed')),
  joined_at  timestamptz,
  left_at    timestamptz,
  created_at timestamptz not null default now(),
  primary key (call_id, user_id)
);

-- -----------------------------------------------------------------------------
-- Indexes
-- -----------------------------------------------------------------------------

create index if not exists idx_conversations_updated_at on public.conversations (updated_at desc);
create index if not exists idx_conversation_members_user on public.conversation_members (user_id) where left_at is null;
create index if not exists idx_conversation_members_conv on public.conversation_members (conversation_id);
create index if not exists idx_messages_conversation_created on public.messages (conversation_id, created_at desc);
create index if not exists idx_messages_conversation_id on public.messages (conversation_id);
create index if not exists idx_attachments_message on public.message_attachments (message_id);
create index if not exists idx_calls_conversation on public.calls (conversation_id, created_at desc);
create index if not exists idx_call_participants_call on public.call_participants (call_id);

-- -----------------------------------------------------------------------------
-- Realtime (typing/presence use channels, not these rows, but messages/calls do)
-- -----------------------------------------------------------------------------

alter publication supabase_realtime add table
  public.conversations,
  public.conversation_members,
  public.messages,
  public.calls,
  public.call_participants;

-- -----------------------------------------------------------------------------
-- Helpers (SECURITY DEFINER, fixed search_path)
-- -----------------------------------------------------------------------------

create or replace function public.is_conversation_member(p_conversation_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = p_conversation_id
      and cm.user_id = auth.uid()
      and cm.left_at is null
  );
$$;

-- Create a conversation (direct or group). For direct, returns any existing
-- 1:1 conversation between exactly the same two members instead of duplicating.
create or replace function public.create_conversation(
  p_type        text,
  p_name        text default null,
  p_member_ids  uuid[] default '{}',
  p_creator     uuid default auth.uid()
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_member uuid;
begin
  if auth.uid() is null or p_creator is distinct from auth.uid() then
    raise exception 'Not authenticated';
  end if;
  if not (p_creator = any(p_member_ids)) then
    raise exception 'Creator must be a member of the conversation';
  end if;
  if p_type = 'direct' then
    select c.id into v_id
    from public.conversations c
    where c.type = 'direct'
      and (
        select array_agg(cm.user_id order by cm.user_id)
        from public.conversation_members cm
        where cm.conversation_id = c.id and cm.left_at is null
      ) = (
        select array_agg(u order by u) from unnest(p_member_ids) u
      )
    limit 1;
    if found then
      return v_id;
    end if;
  end if;

  insert into public.conversations (type, name, created_by)
  values (p_type, nullif(p_name, ''), p_creator)
  returning id into v_id;

  if p_type = 'group' then
    insert into public.conversation_members (conversation_id, user_id, role)
    values (v_id, p_creator, 'admin');
  else
    insert into public.conversation_members (conversation_id, user_id, role)
    values (v_id, p_creator, 'member');
  end if;

  foreach v_member in array p_member_ids loop
    if v_member <> p_creator then
      insert into public.conversation_members (conversation_id, user_id, role)
      values (v_id, v_member, 'member')
      on conflict (conversation_id, user_id) do update set left_at = null;
    end if;
  end loop;

  return v_id;
end;
$$;

-- Add members to a group conversation. Caller must be an admin of the group.
create or replace function public.add_conversation_members(
  p_conversation_id uuid,
  p_user_ids uuid[]
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_role text;
  v_type text;
  v_uid uuid;
begin
  select c.type into v_type from public.conversations c where c.id = p_conversation_id;
  if v_type <> 'group' then
    raise exception 'Only group conversations support adding members';
  end if;
  select cm.role into v_caller_role
  from public.conversation_members cm
  where cm.conversation_id = p_conversation_id and cm.user_id = auth.uid() and cm.left_at is null;
  if v_caller_role <> 'admin' then
    raise exception 'Only group admins can add members';
  end if;
  foreach v_uid in array p_user_ids loop
    insert into public.conversation_members (conversation_id, user_id, role)
    values (p_conversation_id, v_uid, 'member')
    on conflict (conversation_id, user_id) do update set left_at = null;
  end loop;
  return true;
end;
$$;

-- Remove a member (or leave a group). Self-removal always allowed for members.
-- Admin removal of others requires admin role. Removing the last admin promotes
-- another active member.
create or replace function public.remove_conversation_member(
  p_conversation_id uuid,
  p_user_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_role text;
  v_target_role text;
  v_new_admin uuid;
begin
  select cm.role into v_caller_role
  from public.conversation_members cm
  where cm.conversation_id = p_conversation_id and cm.user_id = auth.uid() and cm.left_at is null;

  if p_user_id = auth.uid() then
    -- Self leave: any active member may leave.
    if v_caller_role is null then
      raise exception 'Not a member of this conversation';
    end if;
  else
    -- Removing someone else requires admin.
    if v_caller_role <> 'admin' then
      raise exception 'Only group admins can remove members';
    end if;
  end if;

  select cm.role into v_target_role
  from public.conversation_members cm
  where cm.conversation_id = p_conversation_id and cm.user_id = p_user_id;

  update public.conversation_members
  set left_at = now()
  where conversation_id = p_conversation_id and user_id = p_user_id and left_at is null;

  -- If we removed the last remaining admin, promote the earliest active member.
  if v_target_role = 'admin' then
    select cm.user_id into v_new_admin
    from public.conversation_members cm
    where cm.conversation_id = p_conversation_id and cm.left_at is null
    order by cm.joined_at asc
    limit 1;
    if v_new_admin is not null then
      update public.conversation_members
      set role = 'admin'
      where conversation_id = p_conversation_id and user_id = v_new_admin;
    end if;
  end if;

  return true;
end;
$$;

-- Rename a group. Caller must be an admin.
create or replace function public.rename_conversation(
  p_conversation_id uuid,
  p_name text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_role text;
  v_type text;
begin
  select c.type into v_type from public.conversations c where c.id = p_conversation_id;
  if v_type <> 'group' then
    raise exception 'Only group conversations can be renamed';
  end if;
  select cm.role into v_caller_role
  from public.conversation_members cm
  where cm.conversation_id = p_conversation_id and cm.user_id = auth.uid() and cm.left_at is null;
  if v_caller_role <> 'admin' then
    raise exception 'Only group admins can rename the conversation';
  end if;
  update public.conversations set name = nullif(p_name, ''), updated_at = now()
  where id = p_conversation_id;
  return true;
end;
$$;

-- Mark a conversation read up to "now" for the current user.
create or replace function public.mark_conversation_read(p_conversation_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.conversation_members
  set last_read_at = now()
  where conversation_id = p_conversation_id and user_id = auth.uid() and left_at is null;
  return true;
end;
$$;

-- Add call participants (invitees). Only members of the conversation may be
-- invited, and the caller must be a member.
create or replace function public.add_call_participants(
  p_call_id uuid,
  p_user_ids uuid[]
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_conversation uuid;
  v_uid uuid;
begin
  select conversation_id into v_conversation from public.calls where id = p_call_id;
  if not public.is_conversation_member(v_conversation) then
    raise exception 'Caller is not a member of this conversation';
  end if;
  foreach v_uid in array p_user_ids loop
    -- Only active members of the call's conversation can be invited.
    if exists (
      select 1 from public.conversation_members cm
      where cm.conversation_id = v_conversation and cm.user_id = v_uid and cm.left_at is null
    ) then
      insert into public.call_participants (call_id, user_id, status)
      values (p_call_id, v_uid, 'invited')
      on conflict (call_id, user_id) do nothing;
    end if;
  end loop;
  return true;
end;
$$;

-- End a call and reconcile participants. Any member may end; this also marks
-- all still-joined participants as left.
create or replace function public.end_call(p_call_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_conversation uuid;
begin
  select conversation_id into v_conversation from public.calls where id = p_call_id;
  if not public.is_conversation_member(v_conversation) then
    raise exception 'Caller is not a member of this conversation';
  end if;
  update public.calls set status = 'ended', ended_at = now() where id = p_call_id;
  update public.call_participants set status = 'left', left_at = now()
  where call_id = p_call_id and left_at is null;
  return true;
end;
$$;

-- Latest message per conversation, restricted to conversations the caller is a
-- member of (enforced via is_conversation_member, which reads the caller's JWT).
create or replace function public.conversation_last_messages(p_conversation_ids uuid[])
returns table (
  conversation_id uuid,
  id uuid,
  content text,
  sender_id uuid,
  created_at timestamptz,
  deleted_at timestamptz
)
language sql
security definer
set search_path = public
stable
as $$
  select distinct on (m.conversation_id)
         m.conversation_id, m.id, m.content, m.sender_id, m.created_at, m.deleted_at
  from public.messages m
  where m.conversation_id = any(p_conversation_ids)
    and public.is_conversation_member(m.conversation_id)
  order by m.conversation_id, m.created_at desc
$$;

-- Unread message counts per conversation for the caller (excludes own messages
-- and read ones).
create or replace function public.unread_counts()
returns table (conversation_id uuid, unread bigint)
language sql
security definer
set search_path = public
stable
as $$
  select m.conversation_id, count(*)::bigint as unread
  from public.messages m
  join public.conversation_members cm on cm.conversation_id = m.conversation_id
  where cm.user_id = auth.uid()
    and cm.left_at is null
    and m.sender_id <> auth.uid()
    and m.deleted_at is null
    and (cm.last_read_at is null or m.created_at > cm.last_read_at)
  group by m.conversation_id
$$;

-- Pre-signup availability check (callable by anon; reveals only a boolean).
create or replace function public.username_available(p_username text)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select not exists (select 1 from public.profiles where username = lower(p_username));
$$;

-- Touch conversation.updated_at so the list re-sorts on new activity.
create or replace function public.touch_conversation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.conversations set updated_at = now() where id = new.conversation_id;
  return new;
end;
$$;

create or replace trigger trg_touch_conversation
after insert on public.messages
for each row execute function public.touch_conversation();

-- Auto-create a profile row for every new auth user (placeholder; the app
-- updates username/display_name on sign-up).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_username text;
  v_display text;
begin
  v_username := nullif(trim(coalesce(new.raw_user_meta_data ->> 'username', '')), '');
  v_display := nullif(trim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), '');
  if v_username is null then
    v_username := 'user_' || to_char(now(), 'YYYYMMDDHH24MISS') || floor(random() * 1000)::text;
  end if;
  if v_display is null then
    v_display := 'New User';
  end if;
  v_username := lower(v_username);
  insert into public.profiles (id, username, display_name)
  values (new.id, v_username, v_display)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists trg_handle_new_user on auth.users;
create trigger trg_handle_new_user
after insert on auth.users
for each row execute function public.handle_new_user();

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.message_attachments enable row level security;
alter table public.calls enable row level security;
alter table public.call_participants enable row level security;

-- profiles: any signed-in user may read (no email is stored here). A user may
-- only insert/update their own row.
create policy "profiles_select" on public.profiles
  for select using (auth.role() = 'authenticated');

create policy "profiles_insert_self" on public.profiles
  for insert with check (auth.uid() = id);

create policy "profiles_update_self" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- conversations: readable only by members. All writes go through functions.
create policy "conversations_select_member" on public.conversations
  for select using (public.is_conversation_member(id));

-- conversation_members: readable by members of that conversation.
create policy "members_select" on public.conversation_members
  for select using (public.is_conversation_member(conversation_id));

-- messages: readable by conversation members. Insertable by members as themselves.
create policy "messages_select_member" on public.messages
  for select using (public.is_conversation_member(conversation_id));

create policy "messages_insert_member" on public.messages
  for insert with check (
    public.is_conversation_member(conversation_id) and auth.uid() = sender_id
  );

-- Own messages may be edited (soft) or deleted (soft).
create policy "messages_update_own" on public.messages
  for update using (auth.uid() = sender_id) with check (auth.uid() = sender_id);

-- message_attachments: readable by conversation members; insertable by the
-- uploader who is a member of the attachment's conversation.
create policy "attachments_select_member" on public.message_attachments
  for select using (
    exists (
      select 1 from public.messages m
      join public.conversation_members cm on cm.conversation_id = m.conversation_id
      where m.id = message_attachments.message_id
        and cm.user_id = auth.uid() and cm.left_at is null
    )
  );

create policy "attachments_insert_member" on public.message_attachments
  for insert with check (
    auth.uid() = uploader_id
    and exists (
      select 1 from public.messages m
      where m.id = message_attachments.message_id
        and public.is_conversation_member(m.conversation_id)
    )
  );

-- calls: readable/insertable by conversation members.
create policy "calls_select_member" on public.calls
  for select using (public.is_conversation_member(conversation_id));

create policy "calls_insert_member" on public.calls
  for insert with check (
    public.is_conversation_member(conversation_id) and auth.uid() = started_by
  );

create policy "calls_update_member" on public.calls
  for update using (public.is_conversation_member(conversation_id))
  with check (public.is_conversation_member(conversation_id));

-- call_participants: readable by conversation members; a user may only insert
-- themselves (invites to others go through add_call_participants RPC).
create policy "call_participants_select_member" on public.call_participants
  for select using (
    exists (
      select 1 from public.calls c
      where c.id = call_participants.call_id
        and public.is_conversation_member(c.conversation_id)
    )
  );

create policy "call_participants_insert_self" on public.call_participants
  for insert with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.calls c
      where c.id = call_participants.call_id
        and public.is_conversation_member(c.conversation_id)
    )
  );

create policy "call_participants_update_self" on public.call_participants
  for update using (
    auth.uid() = user_id
    and exists (
      select 1 from public.calls c
      where c.id = call_participants.call_id
        and public.is_conversation_member(c.conversation_id)
    )
  ) with check (auth.uid() = user_id);
