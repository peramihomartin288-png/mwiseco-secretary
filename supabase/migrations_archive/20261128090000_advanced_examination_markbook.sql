-- MWISECO Advanced Examination, Smart Markbook audit and workflow metadata.
-- Applied to project noenzruyiqlgymherpww; safe to re-run.

alter table public.result_requests
  add column if not exists workflow_status text not null default 'open',
  add column if not exists exam_date date,
  add column if not exists max_marks numeric(7,2) not null default 100,
  add column if not exists grading_scale jsonb not null default '[{"grade":"A","min":75,"max":100},{"grade":"B","min":65,"max":74.99},{"grade":"C","min":45,"max":64.99},{"grade":"D","min":30,"max":44.99},{"grade":"F","min":0,"max":29.99}]'::jsonb,
  add column if not exists submitted_at timestamptz,
  add column if not exists reviewed_at timestamptz,
  add column if not exists approved_at timestamptz,
  add column if not exists published_at timestamptz;

alter table public.result_requests drop constraint if exists result_requests_workflow_status_check;
alter table public.result_requests add constraint result_requests_workflow_status_check
  check (workflow_status in ('draft','open','submitted','reviewed','approved','published','closed'));
alter table public.result_requests drop constraint if exists result_requests_max_marks_check;
alter table public.result_requests add constraint result_requests_max_marks_check check (max_marks > 0 and max_marks <= 10000);
create index if not exists result_requests_workflow_idx on public.result_requests (year, form, workflow_status, created_at desc);

create table if not exists public.teacher_mark_audit (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null,
  request_subject_id uuid not null,
  profile_id uuid not null,
  student_id uuid,
  student_number text not null,
  previous_marks numeric,
  new_marks numeric not null,
  action text not null check (action in ('insert','update')),
  changed_at timestamptz not null default now()
);
create index if not exists teacher_mark_audit_request_idx on public.teacher_mark_audit (request_subject_id, changed_at desc);
create index if not exists teacher_mark_audit_profile_idx on public.teacher_mark_audit (profile_id, changed_at desc);
alter table public.teacher_mark_audit enable row level security;
revoke all on public.teacher_mark_audit from public, anon, authenticated;
grant all on public.teacher_mark_audit to service_role;

create or replace function public.audit_teacher_mark_change()
returns trigger language plpgsql security invoker set search_path = pg_catalog, public
as $$
begin
  insert into public.teacher_mark_audit
    (entry_id, request_subject_id, profile_id, student_id, student_number, previous_marks, new_marks, action)
  values
    (new.id, new.request_subject_id, new.profile_id, new.student_id, new.student_number,
     case when tg_op = 'UPDATE' then old.marks else null end,
     new.marks, case when tg_op = 'UPDATE' then 'update' else 'insert' end);
  return new;
end;
$$;
drop trigger if exists teacher_mark_audit_trigger on public.teacher_result_entries;
create trigger teacher_mark_audit_trigger after insert or update of marks on public.teacher_result_entries
for each row execute function public.audit_teacher_mark_change();

-- Connect approved teacher markbooks to the official school-results dataset.
alter table public.results_school add column if not exists source_request_id uuid;
create unique index if not exists results_school_source_request_student_uidx
  on public.results_school (source_request_id, student_number);

-- Publication is called only by the Secretary Edge Function after its session check.
create or replace function public.publish_teacher_exam_results(p_request_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_request public.result_requests%rowtype;
  v_links integer;
  v_published integer := 0;
begin
  select * into v_request from public.result_requests where id = p_request_id for update;
  if not found then raise exception 'Ombi la mtihani halijapatikana.' using errcode = 'P0002'; end if;
  if v_request.workflow_status <> 'approved' or v_request.status <> 'open' then
    raise exception 'Mtihani lazima uwe umeidhinishwa kabla ya kuchapisha.' using errcode = '55000';
  end if;
  if v_request.max_marks <= 0 then raise exception 'Kiwango cha juu cha alama si sahihi.' using errcode = '22023'; end if;
  if exists (
    select 1 from public.results_school
    where exam_type=v_request.exam_type and form=v_request.form and year=v_request.year
      and coalesce(student_number,'') like 'S3375/%'
      and source_request_id is distinct from p_request_id
  ) then
    raise exception 'Tayari kuna matokeo ya kundi hili yaliyowekwa nje ya mtihani huu. Kagua kundi la Matokeo kwanza.' using errcode='23505';
  end if;
  select count(*) into v_links from public.result_request_subjects where request_id = p_request_id;
  if v_links = 0 then raise exception 'Mtihani hauna masomo yaliyopangiwa walimu.' using errcode = '22023'; end if;
  if exists (select 1 from public.result_request_subjects where request_id=p_request_id group by upper(btrim(subject_name)) having count(*)>1) then
    raise exception 'Somo limepangiwa zaidi ya mwalimu mmoja. Chagua mwalimu mmoja kwa kila somo.' using errcode = '23505';
  end if;
  if exists (
    select 1 from public.result_request_subjects l
    left join public.teacher_result_progress p on p.request_subject_id=l.id and p.profile_id=l.assigned_profile_id
    where l.request_id=p_request_id and (l.assigned_profile_id is null or p.id is null or p.status<>'completed' or p.students_total=0 or p.students_entered<>p.students_total)
  ) then raise exception 'Bado kuna mwalimu ambaye hajakamilisha uingizaji wa alama.' using errcode = '55000'; end if;
  if exists (
    select 1 from public.result_request_subjects l
    join public.result_request_students rs on rs.request_subject_id=l.id
    left join public.teacher_result_entries e on e.request_subject_id=l.id and e.profile_id=l.assigned_profile_id and e.student_id=rs.student_id
    where l.request_id=p_request_id and e.id is null
  ) then raise exception 'Kuna mwanafunzi ambaye bado hana alama.' using errcode = '55000'; end if;

  with raw_marks as (
    select rs.student_id,rs.student_number,rs.student_name,
      case when upper(btrim(coalesce(s.sex,''))) in ('M','MALE','ME') then 'M'
           when upper(btrim(coalesce(s.sex,''))) in ('F','FEMALE','KE') then 'F' else 'U' end as sex,
      l.subject_name,e.marks,round((e.marks/v_request.max_marks)*100,2) as percent_mark
    from public.result_request_subjects l
    join public.result_request_students rs on rs.request_subject_id=l.id
    join public.teacher_result_entries e on e.request_subject_id=l.id and e.profile_id=l.assigned_profile_id and e.student_id=rs.student_id
    left join public.students s on s.id=rs.student_id
    where l.request_id=p_request_id
  ), graded as (
    select r.*,coalesce((select upper(g->>'grade') from jsonb_array_elements(v_request.grading_scale) g
      where r.percent_mark >= (g->>'min')::numeric and r.percent_mark <= (g->>'max')::numeric
      order by (g->>'min')::numeric desc limit 1),'F') as grade from raw_marks r
  ), scored as (
    select g.*,case g.grade when 'A' then 1 when 'B' then 2 when 'C' then 3 when 'D' then 4 else 5 end as grade_points from graded g
  ), ranked as (
    select s.*,row_number() over(partition by student_id order by grade_points,subject_name) as subject_rank,
      count(*) over(partition by student_id) as subject_count from scored s
  ), aggregated as (
    select student_id,max(student_number) as student_number,max(student_name) as student_name,max(sex) as sex,
      jsonb_object_agg(subject_name,grade||' | '||to_char(percent_mark,'FM999990.00')) as subjects,
      round(avg(percent_mark),2) as total_average,
      sum(grade_points) filter(where subject_rank<=7)+greatest(0,7-least(max(subject_count),7))*5 as points
    from ranked group by student_id
  ), final_rows as (
    select *,case when points<=17 then 'I' when points<=21 then 'II' when points<=25 then 'III' when points<=33 then 'IV' else '0' end as division from aggregated
  ), upserted as (
    insert into public.results_school(source_request_id,student_number,student_name,exam_type,form,year,sex,points,division,subjects,total_average)
    select p_request_id,student_number,student_name,v_request.exam_type,v_request.form,v_request.year,sex,points::text,division,subjects,total_average from final_rows
    on conflict(source_request_id,student_number) do update set student_name=excluded.student_name,exam_type=excluded.exam_type,
      form=excluded.form,year=excluded.year,sex=excluded.sex,points=excluded.points,division=excluded.division,
      subjects=excluded.subjects,total_average=excluded.total_average returning id
  ) select count(*) into v_published from upserted;
  if v_published=0 then raise exception 'Hakuna matokeo yaliyotengenezwa.' using errcode='22023'; end if;
  insert into public.exam_centres(school_number,exam_type,year,form,total_passed,centre_gpa,div_1,div_2,div_3,div_4,div_0)
  select 'S3375',v_request.exam_type,v_request.year,v_request.form,
    count(*) filter(where division in ('I','II','III','IV'))::integer,coalesce(round(avg(points::numeric)/7,4),0),
    count(*) filter(where division='I')::integer,count(*) filter(where division='II')::integer,
    count(*) filter(where division='III')::integer,count(*) filter(where division='IV')::integer,
    count(*) filter(where division='0')::integer
  from public.results_school where source_request_id=p_request_id
  on conflict(school_number,exam_type,year,form) do update set total_passed=excluded.total_passed,centre_gpa=excluded.centre_gpa,
    div_1=excluded.div_1,div_2=excluded.div_2,div_3=excluded.div_3,div_4=excluded.div_4,div_0=excluded.div_0;
  update public.result_requests set workflow_status='published',status='closed',published_at=now() where id=p_request_id;
  return jsonb_build_object('ok',true,'published',v_published,'request_id',p_request_id);
end;
$$;
revoke all on function public.publish_teacher_exam_results(uuid) from public,anon,authenticated;
grant execute on function public.publish_teacher_exam_results(uuid) to service_role;

-- Lock result-import SECURITY DEFINER RPCs behind the Secretary Edge Function.
revoke all on function public.secretary_import_school_results(text,text,text,text,jsonb,boolean) from public, anon, authenticated;
revoke all on function public.secretary_import_school_results_v2(text,text,text,text,text,jsonb,boolean) from public, anon, authenticated;
grant execute on function public.secretary_import_school_results(text,text,text,text,jsonb,boolean) to service_role;
grant execute on function public.secretary_import_school_results_v2(text,text,text,text,text,jsonb,boolean) to service_role;
