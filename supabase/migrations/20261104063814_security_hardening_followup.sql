
alter table public.admin_settings enable row level security;
revoke all on table public.admin_settings from public, anon, authenticated;

drop policy if exists "Users and admins can update profiles" on public.profiles;
drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile" on public.profiles
for update to authenticated
using ((select auth.uid()) = id)
with check ((select auth.uid()) = id);

create or replace function private.is_admin()
returns boolean language sql stable security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid())
      and role in ('Secretary', 'Admin')
  );
$$;
revoke all on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

create or replace function public.is_admin()
returns boolean language sql stable security invoker
set search_path = public, private, pg_temp
as $$ select private.is_admin(); $$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

create or replace function public.guard_profile_role_change()
returns trigger language plpgsql security invoker
set search_path = public, pg_temp
as $$
begin
  if new.role is distinct from old.role and not public.is_admin() then
    raise exception 'Only an administrator can change profile roles'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists guard_profile_role_change on public.profiles;
create trigger guard_profile_role_change
before update of role on public.profiles
for each row execute function public.guard_profile_role_change();

drop policy if exists "Anyone can insert messages" on public.messages;
drop policy if exists "Public visitors can submit messages" on public.messages;
create policy "Public visitors can submit messages" on public.messages
for insert to anon, authenticated
with check (
  length(trim(name)) between 1 and 120
  and length(trim(contact_info)) between 3 and 200
  and length(trim(message)) between 1 and 5000
);
revoke all on table public.messages from anon;
grant insert on table public.messages to anon;

revoke all on function public.get_storage_usage_metrics() from public, anon, authenticated;
grant execute on function public.get_storage_usage_metrics() to service_role;

alter function public.calculate_total_average() set search_path = public, pg_temp;
alter function public.get_subject_rankings(text,text,text,text) set search_path = public, pg_temp;
alter function public.get_student_overall_rank(text,text,text,text) set search_path = public, pg_temp;
alter function public.get_storage_usage_metrics() set search_path = public, storage, pg_temp;

create index if not exists announcements_author_id_idx on public.announcements(author_id);
alter table public.report_info drop constraint if exists report_info_form_exam_year_unique;
drop policy if exists "Teachers and admins can read terminal results" on public.terminal_results;
