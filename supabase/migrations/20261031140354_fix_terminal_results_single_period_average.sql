CREATE OR REPLACE FUNCTION public.calculate_school_result_grade_summary()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_total_points integer;
  v_subject_count integer;
BEGIN
  IF TG_TABLE_NAME = 'terminal_results' THEN
    WITH marks AS (
      SELECT
        CASE
          WHEN s.value ? 'march' AND s.value ? 'june'
               AND s.value ->> 'march' IS NOT NULL
               AND s.value ->> 'june' IS NOT NULL
            THEN ((s.value ->> 'march')::numeric + (s.value ->> 'june')::numeric) / 2
          WHEN s.value ? 'june' AND s.value ->> 'june' IS NOT NULL
            THEN (s.value ->> 'june')::numeric
          WHEN s.value ? 'march' AND s.value ->> 'march' IS NOT NULL
            THEN (s.value ->> 'march')::numeric
          ELSE NULL
        END AS average_mark
      FROM pg_catalog.jsonb_each(COALESCE(NEW.subjects, '{}'::jsonb)) AS s(key, value)
    ),
    graded AS (
      SELECT
        CASE
          WHEN average_mark >= 75 THEN 1
          WHEN average_mark >= 65 THEN 2
          WHEN average_mark >= 45 THEN 3
          WHEN average_mark >= 30 THEN 4
          ELSE 5
        END AS grade_point,
        average_mark
      FROM marks
      WHERE average_mark IS NOT NULL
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
$function$;