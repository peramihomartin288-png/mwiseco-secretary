-- Timetable improvements: 2-10 streams and grouped special-period slots.
alter table public.timetables
  drop constraint if exists timetables_stream_count_check;
alter table public.timetables
  add constraint timetables_stream_count_check
  check (stream_count between 2 and 10);

alter table public.timetable_slots
  drop constraint if exists timetable_slots_stream_check;
alter table public.timetable_slots
  add constraint timetable_slots_stream_check
  check (stream ~ '^[A-J]$');

alter table public.timetable_slots
  add column if not exists activity_group_id uuid;

create index if not exists timetable_slots_activity_group_idx
  on public.timetable_slots (activity_group_id)
  where activity_group_id is not null;
