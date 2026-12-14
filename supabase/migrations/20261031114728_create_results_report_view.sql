
CREATE OR REPLACE VIEW public.results_report
WITH (security_invoker = true)
AS
SELECT
  id,
  student_number,
  student_name,
  'Terminal'::text AS exam_type,
  form,
  year,
  sex,
  subjects,
  points,
  division,
  created_at
FROM public.terminal_results

UNION ALL

SELECT
  id,
  student_number,
  student_name,
  'Annual'::text AS exam_type,
  form,
  year,
  sex,
  subjects,
  points,
  division,
  created_at
FROM public.annual_results;

GRANT SELECT ON public.results_report TO anon, authenticated;
