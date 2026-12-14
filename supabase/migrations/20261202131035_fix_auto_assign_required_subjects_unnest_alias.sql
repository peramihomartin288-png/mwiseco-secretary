CREATE OR REPLACE FUNCTION public.assign_new_curriculum_required_subjects()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_subject_ids uuid[];
BEGIN
  IF NEW.cohort_start_year IS NULL OR NEW.cohort_start_year < 2025 THEN
    RETURN NEW;
  END IF;

  SELECT array_agg(s.id)
    INTO v_subject_ids
  FROM public.subjects s
  WHERE lower(trim(s.name)) IN (
    lower('Mathematics'), lower('Kiswahili'), lower('English'),
    lower('Business Study'), lower('Geography'),
    lower('Historia ya Tanzania na Maadili')
  );

  IF coalesce(array_length(v_subject_ids, 1), 0) <> 6 THEN
    RAISE EXCEPTION 'New curriculum required subjects are incomplete: expected 6 subjects, found %', coalesce(array_length(v_subject_ids, 1), 0);
  END IF;

  INSERT INTO public.student_subjects (student_id, subject_id, academic_year)
  SELECT NEW.id, u.subject_id, NEW.academic_year
  FROM unnest(v_subject_ids) AS u(subject_id)
  ON CONFLICT (student_id, subject_id, academic_year) DO NOTHING;

  RETURN NEW;
END;
$function$;