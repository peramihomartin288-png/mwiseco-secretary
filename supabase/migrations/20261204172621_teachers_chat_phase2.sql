alter table public.chat_messages
  add column if not exists message_type text not null default 'text'
    check (message_type in ('text','image','file','audio')),
  add column if not exists attachment_path text,
  add column if not exists attachment_name text,
  add column if not exists attachment_mime text,
  add column if not exists attachment_size bigint,
  add column if not exists forwarded_from_id uuid references public.chat_messages(id) on delete set null;

create table if not exists public.chat_message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.chat_messages(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (emoji in ('👍','❤️','😂','😮','🙏','🎉')),
  created_at timestamptz not null default now(),
  unique (message_id, profile_id, emoji)
);
create table if not exists public.chat_pinned_messages (
  conversation_id uuid not null references public.chat_conversations(id) on delete cascade,
  message_id uuid not null references public.chat_messages(id) on delete cascade,
  pinned_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (conversation_id, message_id)
);
create index if not exists chat_reactions_message_idx on public.chat_message_reactions (message_id, created_at);
create index if not exists chat_pins_conversation_idx on public.chat_pinned_messages (conversation_id, created_at desc);
alter table public.chat_message_reactions enable row level security;
alter table public.chat_pinned_messages enable row level security;
revoke all on table public.chat_message_reactions, public.chat_pinned_messages from anon, authenticated;
grant all on table public.chat_message_reactions, public.chat_pinned_messages to service_role;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('teacher-chat-private','teacher-chat-private',false,10485760,array[
'image/jpeg','image/png','image/webp','application/pdf','application/msword',
'application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel',
'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-powerpoint',
'application/vnd.openxmlformats-officedocument.presentationml.presentation','text/plain',
'audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/wav'
]) on conflict (id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;