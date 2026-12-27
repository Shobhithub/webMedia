-- =============================================================================
-- webMedia — private Storage bucket + policies for media attachments
-- =============================================================================
-- Attachments live in a PRIVATE bucket. Download URLs are always signed and
-- time-limited, issued only to conversation members. Uploads are restricted to
-- conversation members and to a path that contains the uploader's own user id.
-- Object path layout: conversations/{conversationId}/{uploaderId}/{uuid}-{name}
-- =============================================================================

-- Private bucket (do not make public).
insert into storage.buckets (id, name, public)
values ('attachments', 'attachments', false)
on conflict (id) do update set public = false;

-- Extract the conversation id from an object name (2nd path segment).
create or replace function public.conversation_id_from_object(p_name text)
returns uuid
language sql
security definer
set search_path = public
immutable
as $$
  select nullif((string_to_array(p_name, '/'))[2], '')::uuid;
$$;

-- Download (SELECT): only conversation members may read an object whose path
-- belongs to their conversation.
create policy "attachments_select_member"
on storage.objects
for select
using (
  bucket_id = 'attachments'
  and public.is_conversation_member(
        public.conversation_id_from_object(name)
      )
);

-- Upload (INSERT): must be a member of the conversation AND the uploader segment
-- of the path must equal the authenticated user (prevents writing into another
-- user's folder / another conversation).
create policy "attachments_insert_member"
on storage.objects
for insert
with check (
  bucket_id = 'attachments'
  and public.is_conversation_member(
        public.conversation_id_from_object(name)
      )
  and (string_to_array(name, '/'))[3]::uuid = auth.uid()
);

-- We intentionally do NOT grant UPDATE/DELETE policies to authenticated users.
-- Orphan cleanup is performed by trusted server scripts using the service role.
