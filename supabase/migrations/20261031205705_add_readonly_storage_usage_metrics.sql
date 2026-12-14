
create or replace function public.get_storage_usage_metrics()
returns jsonb
language sql
security definer
set search_path = public, storage, pg_temp
as $$
  select jsonb_build_object(
    'database_bytes', pg_database_size(current_database()),
    'supabase_storage_bytes', coalesce((select sum((metadata->>'size')::bigint) from storage.objects where metadata ? 'size'), 0),
    'supabase_storage_files', (select count(*) from storage.objects),
    'supabase_storage_buckets', (select count(*) from storage.buckets)
  );
$$;
revoke all on function public.get_storage_usage_metrics() from public;
grant execute on function public.get_storage_usage_metrics() to anon, authenticated;
