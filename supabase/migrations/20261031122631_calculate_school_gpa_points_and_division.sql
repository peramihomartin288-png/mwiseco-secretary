
-- GPA, total points and division are calculated from the best seven subjects
-- using the report average (March+June)/2 or (October+December)/2.
ALTER TABLE public.terminal_results
  ADD COLUMN IF NOT EXISTS gpa numeric(4,2);

ALTER TABLE public.annual_results
  ADD COLUMN IF NOT EXISTS gpa numeric(4,2);

CREATE OR REPLACE FUNCTION public.calculate_school_result_grade_summary()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_total_points integer;
  v_subject_count integer;
BEGIN
  IF TG_TABLE_NAME = 'terminal_results' THEN
    WITH graded AS (
      SELECT
        CASE
          WHEN ((s.value ->> 'march')::numeric + (s.value ->> 'june')::numeric) / 2 >= 75 THEN 1
          WHEN ((s.value ->> 'march')::numeric + (s.value ->> 'june')::numeric) / 2 >= 65 THEN 2
          WHEN ((s.value ->> 'march')::numeric + (s.value ->> 'june')::numeric) / 2 >= 45 THEN 3
          WHEN ((s.value ->> 'march')::numeric + (s.value ->> 'june')::numeric) / 2 >= 30 THEN 4
          ELSE 5
        END AS grade_point,
        ((s.value ->> 'march')::numeric + (s.value ->> 'june')::numeric) / 2 AS average_mark
      FROM pg_catalog.jsonb_each(COALESCE(NEW.subjects, '{}'::jsonb)) AS s(key, value)
      WHERE s.value ? 'march'
        AND s.value ? 'june'
        AND s.value ->> 'march' IS NOT NULL
        AND s.value ->> 'june' IS NOT NULL
    ),
    best_seven AS (
      SELECT grade_point, average_mark
      FROM graded
      ORDER BY grade_point ASC, average_mark DESC
      LIMIT 7
    )
    SELECT count(*)::integer, sum(grade_point)::integer
      INTO v_subject_count, v_total_points
    FROM best_seven;

  ELSIF TG_TABLE_NAME = 'annual_results' THEN
    WITH graded AS (
      SELECT
        CASE
          WHEN ((s.value ->> 'october')::numeric + (s.value ->> 'december')::numeric) / 2 >= 75 THEN 1
          WHEN ((s.value ->> 'october')::numeric + (s.value ->> 'december')::numeric) / 2 >= 65 THEN 2
          WHEN ((s.value ->> 'october')::numeric + (s.value ->> 'december')::numeric) / 2 >= 45 THEN 3
          WHEN ((s.value ->> 'october')::numeric + (s.value ->> 'december')::numeric) / 2 >= 30 THEN 4
          ELSE 5
        END AS grade_point,
        ((s.value ->> 'october')::numeric + (s.value ->> 'december')::numeric) / 2 AS average_mark
      FROM pg_catalog.jsonb_each(COALESCE(NEW.subjects, '{}'::jsonb)) AS s(key, value)
      WHERE s.value ? 'october'
        AND s.value ? 'december'
        AND s.value ->> 'october' IS NOT NULL
        AND s.value ->> 'december' IS NOT NULL
    ),
    best_seven AS (
      SELECT grade_point, average_mark
      FROM graded
      ORDER BY grade_point ASC, average_mark DESC
      LIMIT 7
    )
    SELECT count(*)::integer, sum(grade_point)::integer
      INTO v_subject_count, v_total_points
    FROM best_seven;
  END IF;

  IF COALESCE(v_subject_count, 0) < 7 THEN
    NEW.points := NULL;
    NEW.division := NULL;
    NEW.gpa := NULL;
  ELSE
    NEW.points := v_total_points::text;
    NEW.gpa := round(v_total_points::numeric / 7, 2);
    NEW.division := CASE
      WHEN v_total_points BETWEEN 7 AND 17 THEN 'I'
      WHEN v_total_points BETWEEN 18 AND 22 THEN 'II'
      WHEN v_total_points BETWEEN 23 AND 25 THEN 'III'
      WHEN v_total_points BETWEEN 26 AND 33 THEN 'IV'
      WHEN v_total_points BETWEEN 34 AND 35 THEN '0'
      ELSE NULL
    END;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS terminal_results_grade_summary_trigger ON public.terminal_results;
CREATE TRIGGER terminal_results_grade_summary_trigger
BEFORE INSERT OR UPDATE OF subjects ON public.terminal_results
FOR EACH ROW
EXECUTE FUNCTION public.calculate_school_result_grade_summary();

DROP TRIGGER IF EXISTS annual_results_grade_summary_trigger ON public.annual_results;
CREATE TRIGGER annual_results_grade_summary_trigger
BEFORE INSERT OR UPDATE OF subjects ON public.annual_results
FOR EACH ROW
EXECUTE FUNCTION public.calculate_school_result_grade_summary();

-- Preserve existing report columns and append GPA.
CREATE OR REPLACE VIEW public.results_report
WITH (security_invoker = true)
AS
SELECT
  tr.id,
  tr.student_number,
  tr.student_name,
  'Terminal'::text AS exam_type,
  tr.form,
  tr.year,
  tr.sex,
  (
    SELECT COALESCE(
      pg_catalog.jsonb_object_agg(s.key,
        CASE
          WHEN s.value ? 'march' AND s.value ? 'june'
               AND s.value ->> 'march' IS NOT NULL
               AND s.value ->> 'june' IS NOT NULL
          THEN s.value || pg_catalog.jsonb_build_object(
            'average',
            (((s.value ->> 'march')::numeric + (s.value ->> 'june')::numeric) / 2)
          )
          ELSE s.value - 'average'
        END
      ), '{}'::jsonb
    )
    FROM pg_catalog.jsonb_each(COALESCE(tr.subjects, '{}'::jsonb)) AS s(key, value)
  ) AS subjects,
  tr.points,
  tr.division,
  tr.created_at,
  tr.gpa
FROM public.terminal_results tr

UNION ALL

SELECT
  ar.id,
  ar.student_number,
  ar.student_name,
  'Annual'::text AS exam_type,
  ar.form,
  ar.year,
  ar.sex,
  (
    SELECT COALESCE(
      pg_catalog.jsonb_object_agg(s.key,
        CASE
          WHEN s.value ? 'october' AND s.value ? 'december'
               AND s.value ->> 'october' IS NOT NULL
               AND s.value ->> 'december' IS NOT NULL
          THEN s.value || pg_catalog.jsonb_build_object(
            'average',
            (((s.value ->> 'october')::numeric + (s.value ->> 'december')::numeric) / 2)
          )
          ELSE s.value - 'average'
        END
      ), '{}'::jsonb
    )
    FROM pg_catalog.jsonb_each(COALESCE(ar.subjects, '{}'::jsonb)) AS s(key, value)
  ) AS subjects,
  ar.points,
  ar.division,
  ar.created_at,
  ar.gpa
FROM public.annual_results ar;

GRANT SELECT ON public.results_report TO anon, authenticated;

-- Add GPA to student-facing views without exposing unpublished marks.
CREATE OR REPLACE VIEW public.student_terminal_results
WITH (security_invoker = false)
AS
SELECT
  tr.id,
  tr.student_number,
  tr.student_name,
  tr.form,
  tr.year,
  tr.sex,
  (
    SELECT COALESCE(
      pg_catalog.jsonb_object_agg(s.key,
        CASE
          WHEN tr.march_published AND tr.june_published THEN s.value
          WHEN tr.march_published THEN CASE WHEN s.value ? 'march' THEN pg_catalog.jsonb_build_object('march', s.value -> 'march') ELSE '{}'::jsonb END
          WHEN tr.june_published THEN CASE WHEN s.value ? 'june' THEN pg_catalog.jsonb_build_object('june', s.value -> 'june') ELSE '{}'::jsonb END
          ELSE '{}'::jsonb
        END
      ) FILTER (
        WHERE (tr.march_published AND s.value ? 'march')
           OR (tr.june_published AND s.value ? 'june')
      ), '{}'::jsonb
    )
    FROM pg_catalog.jsonb_each(COALESCE(tr.subjects, '{}'::jsonb)) AS s(key, value)
  ) AS subjects,
  CASE WHEN tr.march_published AND tr.june_published THEN tr.points ELSE NULL END AS points,
  CASE WHEN tr.march_published AND tr.june_published THEN tr.division ELSE NULL END AS division,
  tr.march_published,
  tr.march_published_at,
  tr.june_published,
  tr.june_published_at,
  tr.created_at,
  CASE WHEN tr.march_published AND tr.june_published THEN tr.gpa ELSE NULL END AS gpa
FROM public.terminal_results tr
WHERE tr.march_published OR tr.june_published;

CREATE OR REPLACE VIEW public.student_annual_results
WITH (security_invoker = false)
AS
SELECT
  ar.id,
  ar.student_number,
  ar.student_name,
  ar.form,
  ar.year,
  ar.sex,
  (
    SELECT COALESCE(
      pg_catalog.jsonb_object_agg(s.key,
        CASE
          WHEN ar.october_published AND ar.december_published THEN s.value
          WHEN ar.october_published THEN CASE WHEN s.value ? 'october' THEN pg_catalog.jsonb_build_object('october', s.value -> 'october') ELSE '{}'::jsonb END
          WHEN ar.december_published THEN CASE WHEN s.value ? 'december' THEN pg_catalog.jsonb_build_object('december', s.value -> 'december') ELSE '{}'::jsonb END
          ELSE '{}'::jsonb
        END
      ) FILTER (
        WHERE (ar.october_published AND s.value ? 'october')
           OR (ar.december_published AND s.value ? 'december')
      ), '{}'::jsonb
    )
    FROM pg_catalog.jsonb_each(COALESCE(ar.subjects, '{}'::jsonb)) AS s(key, value)
  ) AS subjects,
  CASE WHEN ar.october_published AND ar.december_published THEN ar.points ELSE NULL END AS points,
  CASE WHEN ar.october_published AND ar.december_published THEN ar.division ELSE NULL END AS division,
  ar.october_published,
  ar.october_published_at,
  ar.december_published,
  ar.december_published_at,
  ar.created_at,
  CASE WHEN ar.october_published AND ar.december_published THEN ar.gpa ELSE NULL END AS gpa
FROM public.annual_results ar
WHERE ar.october_published OR ar.december_published;

GRANT SELECT ON public.student_terminal_results TO anon, authenticated;
GRANT SELECT ON public.student_annual_results TO anon, authenticated;
