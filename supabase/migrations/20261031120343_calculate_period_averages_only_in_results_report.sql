
-- Keep raw month marks in the Terminal and Annual tables.
DROP TRIGGER IF EXISTS terminal_results_average_trigger ON public.terminal_results;
DROP TRIGGER IF EXISTS annual_results_average_trigger ON public.annual_results;

-- Calculate averages only in the report view, without changing stored source marks.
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
      pg_catalog.jsonb_object_agg(
        s.key,
        CASE
          WHEN s.value ? 'march'
           AND s.value ? 'june'
           AND s.value->>'march' IS NOT NULL
           AND s.value->>'june' IS NOT NULL
          THEN s.value || pg_catalog.jsonb_build_object(
            'average',
            (
              (s.value->>'march')::numeric
              + (s.value->>'june')::numeric
            ) / 2
          )
          ELSE s.value - 'average'
        END
      ),
      '{}'::jsonb
    )
    FROM pg_catalog.jsonb_each(COALESCE(tr.subjects, '{}'::jsonb)) AS s(key, value)
  ) AS subjects,
  tr.points,
  tr.division,
  tr.created_at
FROM public.terminal_results AS tr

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
      pg_catalog.jsonb_object_agg(
        s.key,
        CASE
          WHEN s.value ? 'october'
           AND s.value ? 'december'
           AND s.value->>'october' IS NOT NULL
           AND s.value->>'december' IS NOT NULL
          THEN s.value || pg_catalog.jsonb_build_object(
            'average',
            (
              (s.value->>'october')::numeric
              + (s.value->>'december')::numeric
            ) / 2
          )
          ELSE s.value - 'average'
        END
      ),
      '{}'::jsonb
    )
    FROM pg_catalog.jsonb_each(COALESCE(ar.subjects, '{}'::jsonb)) AS s(key, value)
  ) AS subjects,
  ar.points,
  ar.division,
  ar.created_at
FROM public.annual_results AS ar;

GRANT SELECT ON public.results_report TO anon, authenticated;
