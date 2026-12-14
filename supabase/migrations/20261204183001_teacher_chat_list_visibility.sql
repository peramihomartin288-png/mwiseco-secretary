-- Per-teacher chat list visibility. Hiding a conversation never deletes shared messages.
alter table public.chat_participants
  add column if not exists hidden_at timestamptz;

create index if not exists chat_participants_visible_recent_idx
  on public.chat_participants (profile_id, hidden_at, last_read_at desc);

