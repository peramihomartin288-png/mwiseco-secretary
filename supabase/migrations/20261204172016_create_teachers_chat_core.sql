-- MWISECO Teachers Chat: Phase 1 foundation.
-- All chat data is accessed through teacher-api using the existing PIN session.
-- No direct anon/authenticated table policies are created; service-role access stays server-side.

create table if not exists public.chat_conversations (
  id uuid primary key default gen_random_uuid(),
  conversation_type text not null check (conversation_type in ('direct', 'group')),
  title text,
  description text,
  direct_key text unique,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  constraint chat_conversation_shape check (
    (conversation_type = 'direct' and title is null and direct_key is not null)
    or (conversation_type = 'group' and length(trim(coalesce(title, ''))) between 2 and 80 and direct_key is null)
  )
);

create table if not exists public.chat_participants (
  conversation_id uuid not null references public.chat_conversations(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  participant_role text not null default 'member' check (participant_role in ('member', 'admin')),
  joined_at timestamptz not null default now(),
  last_read_at timestamptz,
  muted_until timestamptz,
  primary key (conversation_id, profile_id)
);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.chat_conversations(id) on delete cascade,
  sender_profile_id uuid not null references public.profiles(id) on delete restrict,
  body text not null check (char_length(trim(body)) between 1 and 4000),
  reply_to_id uuid references public.chat_messages(id) on delete set null,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz,
  constraint chat_message_not_self_reply check (reply_to_id is null or reply_to_id <> id)
);

create index if not exists chat_participants_profile_recent_idx
  on public.chat_participants (profile_id, joined_at desc);
create index if not exists chat_messages_conversation_recent_idx
  on public.chat_messages (conversation_id, created_at desc);
create index if not exists chat_conversations_recent_idx
  on public.chat_conversations (last_message_at desc);

create or replace function public.touch_chat_conversation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.chat_conversations
     set last_message_at = new.created_at,
         updated_at = now()
   where id = new.conversation_id;
  return new;
end;
$$;

drop trigger if exists chat_messages_touch_conversation on public.chat_messages;
create trigger chat_messages_touch_conversation
after insert on public.chat_messages
for each row execute function public.touch_chat_conversation();

alter table public.chat_conversations enable row level security;
alter table public.chat_participants enable row level security;
alter table public.chat_messages enable row level security;

-- Intentionally no client-facing policies: custom teacher PIN sessions are
-- validated by the teacher-api Edge Function before any chat data is accessed.

revoke all on table public.chat_conversations, public.chat_participants, public.chat_messages
  from anon, authenticated;
grant all on table public.chat_conversations, public.chat_participants, public.chat_messages
  to service_role;
