
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS cohort_start_year integer;

UPDATE public.students s
SET cohort_start_year = s.academic_year::integer -
  CASE f.name WHEN 'Form 1' THEN 0 WHEN 'Form 2' THEN 1 WHEN 'Form 3' THEN 2 WHEN 'Form 4' THEN 3 END
FROM public.forms f
WHERE f.id = s.form_id
  AND s.academic_year ~ '^[0-9]{4}$'
  AND s.cohort_start_year IS NULL
  AND f.name IN ('Form 1','Form 2','Form 3','Form 4');

CREATE TABLE IF NOT EXISTS public.student_form_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  academic_year text NOT NULL,
  form_id uuid NOT NULL REFERENCES public.forms(id),
  cohort_start_year integer,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(student_id, academic_year)
);

INSERT INTO public.student_form_history(student_id, academic_year, form_id, cohort_start_year)
SELECT id, academic_year, form_id, cohort_start_year
FROM public.students
ON CONFLICT (student_id, academic_year) DO NOTHING;

CREATE OR REPLACE FUNCTION public.set_student_cohort_start_year()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE v_form_name text;
BEGIN
  IF NEW.cohort_start_year IS NULL AND NEW.academic_year ~ '^[0-9]{4}$' THEN
    SELECT name INTO v_form_name FROM public.forms WHERE id = NEW.form_id;
    NEW.cohort_start_year := NEW.academic_year::integer -
      CASE v_form_name WHEN 'Form 1' THEN 0 WHEN 'Form 2' THEN 1 WHEN 'Form 3' THEN 2 WHEN 'Form 4' THEN 3 ELSE 0 END;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS students_set_cohort_start_year ON public.students;
CREATE TRIGGER students_set_cohort_start_year
BEFORE INSERT OR UPDATE OF form_id, academic_year, cohort_start_year ON public.students
FOR EACH ROW EXECUTE FUNCTION public.set_student_cohort_start_year();

CREATE OR REPLACE FUNCTION public.advance_students_academic_year(p_from_year integer, p_to_year integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_form1 uuid;
  v_form2 uuid;
  v_form3 uuid;
  v_form4 uuid;
  v_moved integer := 0;
  v_graduated integer := 0;
  v_subjects integer := 0;
BEGIN
  IF p_to_year <> p_from_year + 1 THEN
    RAISE EXCEPTION 'Mwaka mpya lazima uwe mwaka unaofuata moja kwa moja.';
  END IF;

  SELECT id INTO v_form1 FROM forms WHERE name='Form 1';
  SELECT id INTO v_form2 FROM forms WHERE name='Form 2';
  SELECT id INTO v_form3 FROM forms WHERE name='Form 3';
  SELECT id INTO v_form4 FROM forms WHERE name='Form 4';

  IF v_form1 IS NULL OR v_form2 IS NULL OR v_form3 IS NULL OR v_form4 IS NULL THEN
    RAISE EXCEPTION 'Fomu za Form 1 hadi Form 4 hazijakamilika.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM students WHERE academic_year=p_from_year::text AND is_active=true) THEN
    RAISE EXCEPTION 'Hakuna wanafunzi hai wa mwaka % wa kuwaendeleza.', p_from_year;
  END IF;

  INSERT INTO student_form_history(student_id, academic_year, form_id, cohort_start_year)
  SELECT id, academic_year, form_id, cohort_start_year
  FROM students
  WHERE academic_year=p_from_year::text
  ON CONFLICT (student_id, academic_year) DO NOTHING;

  INSERT INTO student_subjects(student_id, subject_id, academic_year, approval_status)
  SELECT ss.student_id, ss.subject_id, p_to_year::text, ss.approval_status
  FROM student_subjects ss
  JOIN students s ON s.id=ss.student_id
  WHERE s.academic_year=p_from_year::text
    AND s.is_active=true
    AND s.form_id IN (v_form1,v_form2,v_form3)
    AND ss.academic_year=p_from_year::text
  ON CONFLICT (student_id, subject_id, academic_year) DO NOTHING;
  GET DIAGNOSTICS v_subjects = ROW_COUNT;

  UPDATE students
  SET form_id = CASE form_id
      WHEN v_form1 THEN v_form2
      WHEN v_form2 THEN v_form3
      WHEN v_form3 THEN v_form4
    END,
    academic_year = p_to_year::text,
    updated_at = now()
  WHERE academic_year=p_from_year::text
    AND is_active=true
    AND form_id IN (v_form1,v_form2,v_form3);
  GET DIAGNOSTICS v_moved = ROW_COUNT;

  UPDATE students
  SET is_active=false, updated_at=now()
  WHERE academic_year=p_from_year::text
    AND is_active=true
    AND form_id=v_form4;
  GET DIAGNOSTICS v_graduated = ROW_COUNT;

  RETURN jsonb_build_object(
    'from_year', p_from_year,
    'to_year', p_to_year,
    'promoted_students', v_moved,
    'graduated_students', v_graduated,
    'copied_subject_registrations', v_subjects
  );
END;
$$;

REVOKE ALL ON FUNCTION public.advance_students_academic_year(integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.advance_students_academic_year(integer, integer) TO authenticated;
