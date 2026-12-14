
alter view public.student_annual_results set (security_invoker = true);
alter view public.student_terminal_results set (security_invoker = true);
alter function public.get_necta_years(text) set search_path = public, pg_temp;
alter function public.get_unique_necta_years(text) set search_path = public, pg_temp;
alter function public.is_admin() set search_path = public, pg_temp;
alter function public.search_results(text) set search_path = public, pg_temp;
alter function public.update_modified_column() set search_path = public, pg_temp;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;
alter table public.exam_centres drop constraint if exists unique_centre_exam_year;
alter table public.results_necta drop constraint if exists unique_student_exam_year;
create index if not exists results_school_exam_year_form_idx on public.results_school (exam_type, year, form);
create index if not exists messages_created_at_idx on public.messages (created_at desc);
create index if not exists events_event_date_idx on public.events (event_date);
create index if not exists library_form_subject_idx on public.library (form, subject);
