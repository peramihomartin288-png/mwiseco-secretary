-- Extend timetable slots for the Secretary's manual timetable builder.
-- Lesson entries continue to reference teaching_allocations_2027.
-- Non-lesson entries are stored as activities with their own display label.

alter table public.timetable_slots
  add column if not exists slot_type text not null default 'lesson',
  add column if not exists activity_name text;

alter table public.timetable_slots
  alter column start_time drop not null,
  alter column end_time drop not null;

alter table public.timetable_slots
  drop constraint if exists timetable_slots_period_no_check,
  drop constraint if exists timetable_slots_time_order;

alter table public.timetable_slots
  add constraint timetable_slots_period_no_check
    check (period_no between 1 and 11),
  add constraint timetable_slots_time_order
    check (
      (period_no between 1 and 10 and start_time is not null and end_time is not null and end_time > start_time)
      or
      (period_no = 11 and start_time is null and end_time is null)
    ),
  add constraint timetable_slots_slot_type_check
    check (slot_type in ('lesson', 'activity')),
  add constraint timetable_slots_activity_name_check
    check (slot_type <> 'activity' or nullif(btrim(activity_name), '') is not null),
  add constraint timetable_slots_after_class_activity_check
    check (period_no <> 11 or slot_type = 'activity');

create index if not exists timetable_slots_kind_idx
  on public.timetable_slots (timetable_id, slot_type, day_of_week, period_no);

-- The table remains RLS-protected and is accessed via the authenticated
-- Secretary admin API using the service-role proxy only.
alter table public.timetable_slots enable row level security;
revoke all on public.timetable_slots from anon, authenticated;
grant select, insert, update, delete on public.timetable_slots to service_role;
