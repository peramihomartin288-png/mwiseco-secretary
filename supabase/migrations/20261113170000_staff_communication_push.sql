-- Staff communication, notification and Web Push storage.
-- All access is mediated by the existing authenticated Edge Functions.
create table if not exists public.staff_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  sender_type text not null check (sender_type in ('secretary','teacher')),
  sender_profile_id uuid references public.profiles(id) on delete cascade,
  sender_email text,
  recipient_type text not null check (recipient_type in ('secretary','teacher')),
  recipient_profile_id uuid references public.profiles(id) on delete cascade,
  recipient_email text,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint staff_messages_sender_identity check (
    (sender_type = 'teacher' and sender_profile_id is not null) or
    (sender_type = 'secretary' and sender_email is not null)
  ),
  constraint staff_messages_recipient_identity check (
    (recipient_type = 'teacher' and recipient_profile_id is not null) or
    (recipient_type = 'secretary' and recipient_email is not null)
  )
);

create index if not exists staff_messages_conversation_created_idx
  on public.staff_messages (conversation_id, created_at desc);
create index if not exists staff_messages_teacher_inbox_idx
  on public.staff_messages (recipient_profile_id, created_at desc)
  where recipient_type = 'teacher';
create index if not exists staff_messages_secretary_inbox_idx
  on public.staff_messages (recipient_email, created_at desc)
  where recipient_type = 'secretary';

create table if not exists public.staff_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_type text not null check (recipient_type in ('secretary','teacher')),
  recipient_profile_id uuid references public.profiles(id) on delete cascade,
  recipient_email text,
  title text not null check (char_length(title) between 1 and 180),
  message text not null check (char_length(message) between 1 and 1000),
  event_type text not null default 'general',
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint staff_notifications_recipient_identity check (
    (recipient_type = 'teacher' and recipient_profile_id is not null) or
    (recipient_type = 'secretary' and recipient_email is not null)
  )
);

create index if not exists staff_notifications_teacher_inbox_idx
  on public.staff_notifications (recipient_profile_id, created_at desc)
  where recipient_type = 'teacher';
create index if not exists staff_notifications_secretary_inbox_idx
  on public.staff_notifications (recipient_email, created_at desc)
  where recipient_type = 'secretary';

create table if not exists public.staff_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  owner_type text not null check (owner_type in ('secretary','teacher')),
  owner_profile_id uuid references public.profiles(id) on delete cascade,
  owner_email text,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint staff_push_subscriptions_owner_identity check (
    (owner_type = 'teacher' and owner_profile_id is not null) or
    (owner_type = 'secretary' and owner_email is not null)
  )
);

create index if not exists staff_push_subscriptions_teacher_idx
  on public.staff_push_subscriptions (owner_profile_id)
  where owner_type = 'teacher';
create index if not exists staff_push_subscriptions_secretary_idx
  on public.staff_push_subscriptions (owner_email)
  where owner_type = 'secretary';

alter table public.staff_messages enable row level security;
alter table public.staff_notifications enable row level security;
alter table public.staff_push_subscriptions enable row level security;

revoke all on public.staff_messages from anon, authenticated;
revoke all on public.staff_notifications from anon, authenticated;
revoke all on public.staff_push_subscriptions from anon, authenticated;
grant all on public.staff_messages to service_role;
grant all on public.staff_notifications to service_role;
grant all on public.staff_push_subscriptions to service_role;


-- When a new subject is assigned, create an in-app notification for that teacher.
-- The Edge Function remains responsible for Web Push delivery.
create or replace function public.notify_staff_teacher_assignment()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if new.assigned_profile_id is not null
     and (tg_op = 'INSERT' or old.assigned_profile_id is distinct from new.assigned_profile_id) then
    insert into public.staff_notifications (
      recipient_type, recipient_profile_id, title, message, event_type, payload
    ) values (
      'teacher',
      new.assigned_profile_id,
      'Kazi mpya imepewa',
      'Umepewa kazi ya kuingiza matokeo ya somo ' || new.subject_name || '.',
      'subject_assigned',
      jsonb_build_object('requestId', new.request_id, 'requestSubjectId', new.id)
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_notify_staff_teacher_assignment on public.result_request_subjects;
create trigger trg_notify_staff_teacher_assignment
after insert or update of assigned_profile_id on public.result_request_subjects
for each row execute function public.notify_staff_teacher_assignment();


-- Cover existing foreign keys highlighted by the Supabase performance advisor.
create index if not exists result_request_subjects_subject_id_idx
  on public.result_request_subjects (subject_id);
create index if not exists teacher_notifications_request_id_idx
  on public.teacher_notifications (request_id);
create index if not exists teacher_notifications_request_subject_id_idx
  on public.teacher_notifications (request_subject_id);
