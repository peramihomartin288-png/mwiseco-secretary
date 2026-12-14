-- Extend Peramiho data activity coverage and make statement-trigger return explicit.
create or replace function public.peramiho_capture_data_event()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  insert into public.peramiho_data_events(table_name, operation)
  values (tg_table_name, tg_op);
  return null;
end;
$$;

drop trigger if exists peramiho_data_event_profiles on public.profiles;
create trigger peramiho_data_event_profiles after insert or update or delete on public.profiles
for each statement execute function public.peramiho_capture_data_event();

drop trigger if exists peramiho_data_event_library on public.library;
create trigger peramiho_data_event_library after insert or update or delete on public.library
for each statement execute function public.peramiho_capture_data_event();

drop trigger if exists peramiho_data_event_exam_centres on public.exam_centres;
create trigger peramiho_data_event_exam_centres after insert or update or delete on public.exam_centres
for each statement execute function public.peramiho_capture_data_event();
