-- =============================================================================
-- webMedia — authorize private Realtime channels (typing / presence)
-- =============================================================================
-- The client joins channels named `conv:{conversationId}` with
-- `config.private = true`. Supabase exposes the channel name (without the
-- "realtime:" prefix) through realtime.topic(). These policies let only current
-- conversation members subscribe to or broadcast on a conversation's channel.
-- Typing and presence are ephemeral: no table rows are written.
-- =============================================================================

alter table realtime.messages enable row level security;

drop policy if exists "conv_channel_read" on realtime.messages;
create policy "conv_channel_read"
on realtime.messages
for select
to authenticated
using (
  realtime.topic() like 'conv:%'
  and public.is_conversation_member(
        split_part(realtime.topic(), ':', 2)::uuid
      )
);

drop policy if exists "conv_channel_write" on realtime.messages;
create policy "conv_channel_write"
on realtime.messages
for insert
to authenticated
with check (
  realtime.topic() like 'conv:%'
  and public.is_conversation_member(
        split_part(realtime.topic(), ':', 2)::uuid
      )
);
