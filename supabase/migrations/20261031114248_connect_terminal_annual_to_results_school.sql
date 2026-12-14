
create policy "Public can read terminal results"
on public.terminal_results for select to anon, authenticated
using (true);
create policy "Teachers can insert terminal results"
on public.terminal_results for insert to authenticated
with check (exists (select 1 from public.profiles where profiles.id = (select auth.uid()) and profiles.role = 'Mwalimu'));
create policy "Teachers can update terminal results"
on public.terminal_results for update to authenticated
using (exists (select 1 from public.profiles where profiles.id = (select auth.uid()) and profiles.role = 'Mwalimu'))
with check (exists (select 1 from public.profiles where profiles.id = (select auth.uid()) and profiles.role = 'Mwalimu'));
create policy "Teachers can delete terminal results"
on public.terminal_results for delete to authenticated
using (exists (select 1 from public.profiles where profiles.id = (select auth.uid()) and profiles.role = 'Mwalimu'));

create policy "Public can read annual results"
on public.annual_results for select to anon, authenticated
using (true);
create policy "Teachers can insert annual results"
on public.annual_results for insert to authenticated
with check (exists (select 1 from public.profiles where profiles.id = (select auth.uid()) and profiles.role = 'Mwalimu'));
create policy "Teachers can update annual results"
on public.annual_results for update to authenticated
using (exists (select 1 from public.profiles where profiles.id = (select auth.uid()) and profiles.role = 'Mwalimu'))
with check (exists (select 1 from public.profiles where profiles.id = (select auth.uid()) and profiles.role = 'Mwalimu'));
create policy "Teachers can delete annual results"
on public.annual_results for delete to authenticated
using (exists (select 1 from public.profiles where profiles.id = (select auth.uid()) and profiles.role = 'Mwalimu'));

grant select on public.terminal_results, public.annual_results to anon, authenticated;
grant insert, update, delete on public.terminal_results, public.annual_results to authenticated;
grant all on public.terminal_results, public.annual_results to service_role;

create view public.results_school_internal
with (security_invoker = true)
as
select id, student_number, student_name, form, year, sex, subjects, points, division,
       created_at, 'Terminal'::text as exam_type
from public.terminal_results
union all
select id, student_number, student_name, form, year, sex, subjects, points, division,
       created_at, 'Annual'::text as exam_type
from public.annual_results;

grant select on public.results_school_internal to anon, authenticated;
