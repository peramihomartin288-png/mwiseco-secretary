
create or replace function public.publish_teacher_exam_results(p_request_id uuid)
returns jsonb
language plpgsql
set search_path = pg_catalog, public
as $function$
declare
  v_request public.result_requests%rowtype;
  v_published integer := 0;
  v_complete integer := 0;
begin
  select * into v_request
  from public.result_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Ombi la mtihani halijapatikana.' using errcode = 'P0002';
  end if;
  if v_request.status <> 'open' then
    raise exception 'Ombi hili limefungwa; haliwezi kusukumwa tena.' using errcode = '55000';
  end if;
  if coalesce(v_request.max_marks, 0) <= 0 then
    raise exception 'Kiwango cha juu cha alama si sahihi.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.result_request_subjects where request_id = p_request_id) then
    raise exception 'Mtihani hauna masomo yaliyopangiwa.' using errcode = '22023';
  end if;

  with roster_expected as (
    select rs.student_id, rs.student_number, max(rs.student_name) as student_name,
           count(distinct rs.request_subject_id)::integer as expected_subjects,
           max(rs.student_id) as sid
    from public.result_request_subjects l
    join public.result_request_students rs on rs.request_subject_id = l.id
    where l.request_id = p_request_id
    group by rs.student_id, rs.student_number
  ),
  raw_marks as (
    select
      rs.student_id,
      rs.student_number,
      rs.student_name,
      case
        when upper(btrim(coalesce(s.sex,''))) in ('M','MALE','ME') then 'M'
        when upper(btrim(coalesce(s.sex,''))) in ('F','FEMALE','KE') then 'F'
        else 'U'
      end as sex,
      l.subject_name,
      e.marks,
      round((e.marks / v_request.max_marks) * 100, 2) as percent_mark
    from public.result_request_subjects l
    join public.result_request_students rs on rs.request_subject_id = l.id
    join lateral (
      select entry.marks
      from public.teacher_result_entries entry
      where entry.request_subject_id = l.id
        and entry.student_number = rs.student_number
        and (rs.assigned_profile_id is null or entry.profile_id = rs.assigned_profile_id)
      order by entry.updated_at desc nulls last, entry.created_at desc
      limit 1
    ) e on true
    left join public.students s on s.id = rs.student_id
    where l.request_id = p_request_id
  ),
  graded as (
    select r.*,
      coalesce((
        select upper(g->>'grade')
        from jsonb_array_elements(coalesce(v_request.grading_scale, '[
          {"grade":"A","min":75,"max":100},
          {"grade":"B","min":65,"max":74.99},
          {"grade":"C","min":45,"max":64.99},
          {"grade":"D","min":30,"max":44.99},
          {"grade":"F","min":0,"max":29.99}
        ]'::jsonb)) g
        where r.percent_mark >= (g->>'min')::numeric
          and r.percent_mark <= (g->>'max')::numeric
        order by (g->>'min')::numeric desc
        limit 1
      ), 'F') as grade
    from raw_marks r
  ),
  scored as (
    select g.*,
      case g.grade when 'A' then 1 when 'B' then 2 when 'C' then 3 when 'D' then 4 else 5 end as grade_points
    from graded g
  ),
  ranked as (
    select s.*,
      row_number() over (partition by student_id, student_number order by grade_points, subject_name) as subject_rank,
      count(*) over (partition by student_id, student_number) as entered_subjects
    from scored s
  ),
  aggregated as (
    select
      r.student_id,
      r.student_number,
      max(r.student_name) as student_name,
      max(r.sex) as sex,
      jsonb_object_agg(r.subject_name, r.grade || ' | ' || to_char(r.percent_mark, 'FM999990.00')) as subjects,
      round(avg(r.percent_mark), 2) as total_average,
      count(*)::integer as entered_subjects,
      max(re.expected_subjects)::integer as expected_subjects,
      sum(r.grade_points) filter (where r.subject_rank <= 7)
        + greatest(0, 7 - least(max(r.entered_subjects), 7)) * 5 as points
    from ranked r
    join roster_expected re
      on re.student_number = r.student_number
     and re.student_id is not distinct from r.student_id
    group by r.student_id, r.student_number
  ),
  final_rows as (
    select *,
      case when entered_subjects < expected_subjects then null
        when points <= 17 then 'I'
        when points <= 21 then 'II'
        when points <= 25 then 'III'
        when points <= 33 then 'IV'
        else '0'
      end as division
    from aggregated
  ),
  upserted as (
    insert into public.results_school
      (source_request_id, student_number, student_name, exam_type, form, year, sex, points, division, subjects, total_average)
    select
      p_request_id, student_number, student_name, v_request.exam_type, v_request.form,
      v_request.year, sex,
      case when entered_subjects < expected_subjects then null else points::text end,
      division, subjects, total_average
    from final_rows
    on conflict (source_request_id, student_number) do update set
      student_name = excluded.student_name,
      exam_type = excluded.exam_type,
      form = excluded.form,
      year = excluded.year,
      sex = excluded.sex,
      points = excluded.points,
      division = excluded.division,
      subjects = excluded.subjects,
      total_average = excluded.total_average
    returning id
  )
  select count(*) into v_published from upserted;

  select count(*) into v_complete
  from public.results_school
  where source_request_id = p_request_id and division is not null;

  if v_published = 0 then
    raise exception 'Bado hakuna alama zilizohifadhiwa za kusukuma kwenda matokeo.' using errcode = '22023';
  end if;

  insert into public.exam_centres
    (school_number, exam_type, year, form, total_passed, centre_gpa, div_1, div_2, div_3, div_4, div_0)
  select
    'S3375', v_request.exam_type, v_request.year, v_request.form,
    count(*) filter (where division in ('I','II','III','IV'))::integer,
    coalesce(round(avg(points::numeric) filter (where division is not null) / 7, 4), 0),
    count(*) filter (where division = 'I')::integer,
    count(*) filter (where division = 'II')::integer,
    count(*) filter (where division = 'III')::integer,
    count(*) filter (where division = 'IV')::integer,
    count(*) filter (where division = '0')::integer
  from public.results_school
  where source_request_id = p_request_id
  on conflict (school_number, exam_type, year, form) do update set
    total_passed = excluded.total_passed,
    centre_gpa = excluded.centre_gpa,
    div_1 = excluded.div_1,
    div_2 = excluded.div_2,
    div_3 = excluded.div_3,
    div_4 = excluded.div_4,
    div_0 = excluded.div_0;

  update public.result_requests
  set published_at = now()
  where id = p_request_id;

  return jsonb_build_object(
    'ok', true,
    'published', v_published,
    'complete_students', v_complete,
    'request_id', p_request_id,
    'published_at', now()
  );
end;
$function$;
