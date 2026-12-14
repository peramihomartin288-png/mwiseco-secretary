create or replace view public.student_terminal_results as
select
  id,
  student_number,
  student_name,
  form,
  year,
  sex,
  (
    select coalesce(
      jsonb_object_agg(
        s.key,
        case
          when tr.march_published and tr.june_published then s.value
          when tr.march_published then
            case when s.value ? 'march' then jsonb_build_object('march', s.value -> 'march') else '{}'::jsonb end
          when tr.june_published then
            case when s.value ? 'june' then jsonb_build_object('june', s.value -> 'june') else '{}'::jsonb end
          else '{}'::jsonb
        end
      ) filter (
        where (tr.march_published and s.value ? 'march')
           or (tr.june_published and s.value ? 'june')
      ),
      '{}'::jsonb
    )
    from jsonb_each(coalesce(tr.subjects, '{}'::jsonb)) s(key, value)
  ) as subjects,
  case when march_published or june_published then points else null::text end as points,
  case when march_published or june_published then division else null::text end as division,
  march_published,
  march_published_at,
  june_published,
  june_published_at,
  created_at,
  case when march_published and june_published then gpa else null::numeric end as gpa
from public.terminal_results tr
where march_published or june_published;