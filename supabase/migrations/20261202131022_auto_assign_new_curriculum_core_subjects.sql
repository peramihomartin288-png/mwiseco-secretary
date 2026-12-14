CREATE OR REPLACE FUNCTION public.assign_new_curriculum_required_subjects()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_subject_ids uuid[];
BEGIN
  -- New curriculum applies to cohorts that began Form One in 2025 or later.
  -- This includes Form Three 2027 and later promotions to Form Four,
  -- while keeping the legacy Form Four 2027 cohort (start year 2024) unchanged.
  IF NEW.cohort_start_year IS NULL OR NEW.cohort_start_year < 2025 THEN
    RETURN NEW;
  END IF;

  SELECT array_agg(s.id)
    INTO v_subject_ids
  FROM public.subjects s
  WHERE lower(trim(s.name)) IN (
    lower('Mathematics'),
    lower('Kiswahili'),
    lower('English'),
    lower('Business Study'),
    lower('Geography'),
    lower('Historia ya Tanzania na Maadili')
  );

  IF coalesce(array_length(v_subject_ids, 1), 0) <> 6 THEN
    RAISE EXCEPTION 'New curriculum required subjects are incomplete: expected 6 subjects, found %', coalesce(array_length(v_subject_ids, 1), 0);
  END IF;

  INSERT INTO public.student_subjects (student_id, subject_id, academic_year)
  SELECT NEW.id, subject_id, NEW.academic_year
  FROM unnest(v_subject_ids) AS subject_id
  ON CONFLICT (student_id, subject_id, academic_year) DO NOTHING;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS students_auto_assign_new_curriculum_subjects ON public.students;
CREATE TRIGGER students_auto_assign_new_curriculum_subjects
AFTER INSERT OR UPDATE OF form_id, academic_year, cohort_start_year
ON public.students
FOR EACH ROW
EXECUTE FUNCTION public.assign_new_curriculum_required_subjects();

COMMENT ON FUNCTION public.assign_new_curriculum_required_subjects() IS
'Automatically registers the six new-curriculum core subjects for cohorts starting Form One in 2025 or later. Legacy Form Four 2027 remains unchanged.';