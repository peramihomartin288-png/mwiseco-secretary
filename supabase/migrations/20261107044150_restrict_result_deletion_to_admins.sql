
-- Restrict deletion of all result datasets to authenticated administrators.
-- Remove permissive policies that currently allow anonymous users, teachers,
-- or other authenticated users to delete rows.
drop policy if exists "Allow anon delete exam_centres" on public.exam_centres;
drop policy if exists "Allow authenticated delete exam_centres" on public.exam_centres;
drop policy if exists "Teachers and admins can delete results_necta" on public.results_necta;
drop policy if exists "Allow anon delete results_school" on public.results_school;
drop policy if exists "Allow authenticated delete results_school" on public.results_school;
drop policy if exists "Teachers and admins can delete terminal results" on public.terminal_results;
drop policy if exists "Teachers and admins can delete annual results" on public.annual_results;

create policy "Admins only can delete exam_centres"
on public.exam_centres
for delete
to authenticated
using ((select public.is_admin()));

create policy "Admins only can delete results_necta"
on public.results_necta
for delete
to authenticated
using ((select public.is_admin()));

create policy "Admins only can delete results_school"
on public.results_school
for delete
to authenticated
using ((select public.is_admin()));

create policy "Admins only can delete terminal_results"
on public.terminal_results
for delete
to authenticated
using ((select public.is_admin()));

create policy "Admins only can delete annual_results"
on public.annual_results
for delete
to authenticated
using ((select public.is_admin()));

-- Anonymous clients should not hold DELETE table privileges at all.
revoke delete on public.exam_centres, public.results_necta, public.results_school,
  public.terminal_results, public.annual_results from anon;
