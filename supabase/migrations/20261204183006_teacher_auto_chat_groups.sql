-- Automatic subject chat groups and the all-teachers group.
-- profiles.subject is the current teacher assignment field (comma-separated for multiple subjects).
alter table public.chat_conversations
  add column if not exists group_key text,
  add column if not exists group_scope text,
  add column if not exists group_subject_id uuid references public.subjects(id) on delete set null,
  add column if not exists is_active boolean not null default true;

alter table public.chat_conversations
  drop constraint if exists chat_conversations_group_scope_check;
alter table public.chat_conversations
  add constraint chat_conversations_group_scope_check
  check (group_scope is null or group_scope in ('all', 'subject'));

create unique index if not exists chat_conversations_group_key_uidx
  on public.chat_conversations (group_key)
  where group_key is not null;

alter table public.chat_messages
  drop constraint if exists chat_messages_message_type_check;
alter table public.chat_messages
  add constraint chat_messages_message_type_check
  check (message_type in ('text', 'image', 'file', 'audio', 'system'));

create index if not exists chat_conversations_active_group_idx
  on public.chat_conversations (group_scope, group_subject_id)
  where is_active = true;

create or replace function public.sync_teacher_chat_groups_data()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group_id uuid;
  v_subject record;
  v_profile_id uuid;
  v_name text;
  v_target_ids uuid[];
  v_existing_id uuid;
  v_inserted integer;
begin
  -- One persistent all-staff group.
  insert into public.chat_conversations
    (conversation_type, title, description, created_by, group_key, group_scope, is_active)
  select 'group', 'Walimu Wote', 'Kundi la walimu wote wa shule', p.id,
         'school:all', 'all', true
  from public.profiles p
  where exists (
    select 1 from public.teacher_credentials tc
    where tc.profile_id = p.id and tc.is_active = true
  )
  order by p.created_at
  limit 1
  on conflict (group_key) where group_key is not null
  do update set is_active = true
  returning id into v_group_id;

  select id into v_group_id
  from public.chat_conversations
  where group_key = 'school:all'
  limit 1;

  if v_group_id is not null and not exists (
    select 1 from public.chat_messages m where m.conversation_id = v_group_id
  ) then
    select tc.profile_id into v_profile_id
    from public.teacher_credentials tc where tc.is_active = true
    order by tc.created_at limit 1;
    if v_profile_id is not null then
      insert into public.chat_messages (conversation_id, sender_profile_id, body, message_type)
      values (v_group_id, v_profile_id, 'Mfumo: Group la Walimu Wote limeanzishwa.', 'system');
    end if;
  end if;

  select coalesce(array_agg(distinct tc.profile_id), '{}'::uuid[])
    into v_target_ids
  from public.teacher_credentials tc
  where tc.is_active = true;

  if v_group_id is not null then
    foreach v_profile_id in array v_target_ids loop
      insert into public.chat_participants (conversation_id, profile_id, participant_role)
      values (v_group_id, v_profile_id, 'member')
      on conflict (conversation_id, profile_id) do nothing;
      get diagnostics v_inserted = row_count;
      if v_inserted > 0 and exists (
        select 1 from public.chat_messages m where m.conversation_id = v_group_id
      ) then
        select coalesce(p.full_name, 'Mwalimu') into v_name
        from public.profiles p where p.id = v_profile_id;
        insert into public.chat_messages (conversation_id, sender_profile_id, body, message_type)
        values (v_group_id, v_profile_id, 'Mfumo: ' || coalesce(v_name, 'Mwalimu') || ' ameongezwa kwenye group la Walimu Wote.', 'system');
      end if;
    end loop;

    for v_existing_id in
      select cp.profile_id
      from public.chat_participants cp
      where cp.conversation_id = v_group_id
        and not (cp.profile_id = any(v_target_ids))
    loop
      select coalesce(p.full_name, 'Mwalimu') into v_name
      from public.profiles p where p.id = v_existing_id;
      insert into public.chat_messages (conversation_id, sender_profile_id, body, message_type)
      values (v_group_id, v_existing_id, 'Mfumo: ' || coalesce(v_name, 'Mwalimu') || ' ameondolewa kwenye group la Walimu Wote.', 'system');
      delete from public.chat_participants
      where conversation_id = v_group_id and profile_id = v_existing_id;
    end loop;
  end if;

  -- Each subject has one persistent group. It is visible only while at least
  -- two active teachers are assigned to that subject.
  for v_subject in select s.id, s.name from public.subjects s order by s.name loop
    select coalesce(array_agg(distinct p.id), '{}'::uuid[])
      into v_target_ids
    from public.profiles p
    join public.teacher_credentials tc
      on tc.profile_id = p.id and tc.is_active = true
    cross join lateral regexp_split_to_table(coalesce(p.subject, ''), ',') as assigned_subject(value)
    where lower(trim(assigned_subject.value)) = lower(trim(v_subject.name))
       or (lower(trim(assigned_subject.value)) = 'english language' and lower(trim(v_subject.name)) = 'english');

    if cardinality(v_target_ids) >= 2 then
      insert into public.chat_conversations
        (conversation_type, title, description, created_by, group_key, group_scope, group_subject_id, is_active)
      values
        ('group', left(v_subject.name || ' Teachers', 80),
         'Kundi la walimu wanaofundisha ' || v_subject.name,
         v_target_ids[1], 'subject:' || v_subject.id::text, 'subject', v_subject.id, true)
      on conflict (group_key) where group_key is not null
      do update set is_active = true, title = excluded.title,
                    description = excluded.description
      returning id into v_group_id;

      select id into v_group_id
      from public.chat_conversations
      where group_key = 'subject:' || v_subject.id::text
      limit 1;

      if not exists (
        select 1 from public.chat_messages m where m.conversation_id = v_group_id
      ) then
        insert into public.chat_messages (conversation_id, sender_profile_id, body, message_type)
        values (v_group_id, v_target_ids[1], 'Mfumo: Group la ' || v_subject.name || ' Teachers limeanzishwa.', 'system');
      end if;

      foreach v_profile_id in array v_target_ids loop
        insert into public.chat_participants (conversation_id, profile_id, participant_role)
        values (v_group_id, v_profile_id, 'member')
        on conflict (conversation_id, profile_id) do nothing;
        get diagnostics v_inserted = row_count;
        if v_inserted > 0 and exists (
          select 1 from public.chat_messages m where m.conversation_id = v_group_id
        ) then
          select coalesce(p.full_name, 'Mwalimu') into v_name
          from public.profiles p where p.id = v_profile_id;
          insert into public.chat_messages (conversation_id, sender_profile_id, body, message_type)
          values (v_group_id, v_profile_id, 'Mfumo: ' || coalesce(v_name, 'Mwalimu') || ' ameongezwa kwenye group la ' || v_subject.name || '.', 'system');
        end if;
      end loop;
    else
      select id into v_group_id
      from public.chat_conversations
      where group_key = 'subject:' || v_subject.id::text
      limit 1;

      if v_group_id is not null then
        update public.chat_conversations set is_active = false where id = v_group_id;
      end if;
    end if;

    if v_group_id is not null then
      for v_existing_id in
        select cp.profile_id
        from public.chat_participants cp
        where cp.conversation_id = v_group_id
          and not (cp.profile_id = any(v_target_ids))
      loop
        select coalesce(p.full_name, 'Mwalimu') into v_name
        from public.profiles p where p.id = v_existing_id;
        insert into public.chat_messages (conversation_id, sender_profile_id, body, message_type)
        values (v_group_id, v_existing_id, 'Mfumo: ' || coalesce(v_name, 'Mwalimu') || ' ameondoka kwenye group la ' || v_subject.name || '.', 'system');
        delete from public.chat_participants
        where conversation_id = v_group_id and profile_id = v_existing_id;
      end loop;
    end if;
    v_group_id := null;
  end loop;
end;
$$;

create or replace function public.sync_teacher_chat_groups_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.sync_teacher_chat_groups_data();
  return null;
end;
$$;

drop trigger if exists profiles_sync_chat_groups on public.profiles;
create trigger profiles_sync_chat_groups
after insert or delete on public.profiles
for each statement execute function public.sync_teacher_chat_groups_trigger();

drop trigger if exists profiles_update_subject_sync_chat_groups on public.profiles;
create trigger profiles_update_subject_sync_chat_groups
after update of subject on public.profiles
for each statement execute function public.sync_teacher_chat_groups_trigger();

drop trigger if exists teacher_credentials_sync_chat_groups on public.teacher_credentials;
create trigger teacher_credentials_sync_chat_groups
after insert or update or delete on public.teacher_credentials
for each statement execute function public.sync_teacher_chat_groups_trigger();

revoke all on function public.sync_teacher_chat_groups_data() from public, anon, authenticated;
revoke all on function public.sync_teacher_chat_groups_trigger() from public, anon, authenticated;
grant execute on function public.sync_teacher_chat_groups_data() to service_role;

select public.sync_teacher_chat_groups_data();
