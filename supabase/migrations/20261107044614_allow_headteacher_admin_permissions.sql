
create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $function$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and lower(trim(role)) in ('secretary', 'admin', 'mkuu wa shule')
  );
$function$;
