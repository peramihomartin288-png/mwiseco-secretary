-- Protect academic-year history and ensure progression is only invoked by the
-- authenticated Secretary Edge Function using the service role.
ALTER TABLE public.student_form_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.student_form_history FROM anon, authenticated;

-- No browser role should be able to call the SECURITY DEFINER progression routine.
REVOKE EXECUTE ON FUNCTION public.advance_students_academic_year(integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.advance_students_academic_year(integer, integer) TO service_role;

-- This is a trigger function, not a browser-callable API.
REVOKE EXECUTE ON FUNCTION public.assign_new_curriculum_required_subjects() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assign_new_curriculum_required_subjects() TO service_role;
