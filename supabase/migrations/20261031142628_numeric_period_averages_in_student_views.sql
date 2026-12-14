create or replace view public.student_terminal_results as
select
  tr.id,
  tr.student_number,
  tr.student_name,
  tr.form,
  tr.year,
  tr.sex,
  (
    select coalesce(
      jsonb_object_agg(
        s.key,
        (
          case
            when tr.march_published and tr.june_published then (s.value - 'average')
            when tr.march_published then
              case when s.value ? 'march' then jsonb_build_object('march', s.value -> 'march') else '{}'::jsonb end
            when tr.june_published then
              case when s.value ? 'june' then jsonb_build_object('june', s.value -> 'june') else '{}'::jsonb end
            else '{}'::jsonb
          end
        )
        ||
        case
          when tr.march_published and tr.june_published
            and jsonb_typeof(s.value -> 'march') = 'number'
            and jsonb_typeof(s.value -> 'june') = 'number'
            then jsonb_build_object('average', ((s.value ->> 'march')::numeric + (s.value ->> 'june')::numeric) / 2)
          when tr.march_published and jsonb_typeof(s.value -> 'march') = 'number'
            and (not tr.june_published or jsonb_typeof(s.value -> 'june') <> 'number' or not (s.value ? 'june'))
            then jsonb_build_object('average', (s.value ->> 'march')::numeric / 2)
          when tr.june_published and jsonb_typeof(s.value -> 'june') = 'number'
            and (not tr.march_published or jsonb_typeof(s.value -> 'march') <> 'number' or not (s.value ? 'march'))
            then jsonb_build_object('average', (s.value ->> 'june')::numeric / 2)
          else '{}'::jsonb
        end
      ) filter (
        where (tr.march_published and s.value ? 'march')
           or (tr.june_published and s.value ? 'june')
      ),
      '{}'::jsonb
    )
    from jsonb_each(coalesce(tr.subjects, '{}'::jsonb)) as s(key, value)
  ) as subjects,
  case when tr.march_published or tr.june_published then tr.points else null::text end as points,
  case when tr.march_published or tr.june_published then tr.division else null::text end as division,
  tr.march_published,
  tr.march_published_at,
  tr.june_published,
  tr.june_published_at,
  tr.created_at,
  case when tr.march_published and tr.june_published then tr.gpa else null::numeric end as gpa
from public.terminal_results tr
where tr.march_published or tr.june_published;

create or replace view public.student_annual_results as
select
  ar.id,
  ar.student_number,
  ar.student_name,
  ar.form,
  ar.year,
  ar.sex,
  (
    select coalesce(
      jsonb_object_agg(
        s.key,
        (
          case
            when ar.october_published and ar.december_published then (s.value - 'average')
            when ar.october_published then
              case when s.value ? 'october' then jsonb_build_object('october', s.value -> 'october') else '{}'::jsonb end
            when ar.december_published then
              case when s.value ? 'december' then jsonb_build_object('december', s.value -> 'december') else '{}'::jsonb end
            else '{}'::jsonb
          end
        )
        ||
        case
          when ar.october_published and ar.december_published
            and jsonb_typeof(s.value -> 'october') = 'number'
            and jsonb_typeof(s.value -> 'december') = 'number'
            then jsonb_build_object('average', ((s.value ->> 'october')::numeric + (s.value ->> 'december')::numeric) / 2)
          when ar.october_published and jsonb_typeof(s.value -> 'october') = 'number'
            and (not ar.december_published or jsonb_typeof(s.value -> 'december') <> 'number' or not (s.value ? 'december'))
            then jsonb_build_object('average', (s.value ->> 'october')::numeric / 2)
          when ar.december_published and jsonb_typeof(s.value -> 'december') = 'number'
            and (not ar.october_published or jsonb_typeof(s.value -> 'october') <> 'number' or not (s.value ? 'october'))
            then jsonb_build_object('average', (s.value ->> 'december')::numeric / 2)
          else '{}'::jsonb
        end
      ) filter (
        where (ar.october_published and s.value ? 'october')
           or (ar.december_published and s.value ? 'december')
      ),
      '{}'::jsonb
    )
    from jsonb_each(coalesce(ar.subjects, '{}'::jsonb)) as s(key, value)
  ) as subjects,
  case when ar.october_published and ar.december_published then ar.points else null::text end as points,
  case when ar.october_published and ar.december_published then ar.division else null::text end as division,
  ar.october_published,
  ar.october_published_at,
  ar.december_published,
  ar.december_published_at,
  ar.created_at,
  case when ar.october_published and ar.december_published then ar.gpa else null::numeric end as gpa
from public.annual_results ar
where ar.october_published or ar.december_published;