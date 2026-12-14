create table if not exists public.report_info (
  id uuid primary key default gen_random_uuid(),
  form text not null,
  exam_type text not null,
  year text not null,
  school_name text,
  council_name text default 'KOROGWE DISTRICT COUNCIL',
  phone text,
  email text,
  postal_address text,
  report_date text,
  class_teacher_name text,
  class_teacher_comment text,
  headteacher_name text,
  headteacher_comment text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint report_info_form_exam_year_unique unique (form, exam_type, year)
);
alter table public.report_info enable row level security;
drop policy if exists "Public can manage report info" on public.report_info;
create policy "Public can manage report info" on public.report_info for all to public using (true) with check (true);
