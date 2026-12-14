
-- Keep each student's period results in one row per form and year.
CREATE UNIQUE INDEX IF NOT EXISTS terminal_results_student_form_year_uidx
ON public.terminal_results (student_number, form, year);

CREATE UNIQUE INDEX IF NOT EXISTS annual_results_student_form_year_uidx
ON public.annual_results (student_number, form, year);

-- Restrict the source selector to the five agreed exam types.
ALTER TABLE public.results_school
  ADD CONSTRAINT results_school_exam_type_check
  CHECK (exam_type IN ('March', 'June', 'October', 'December', 'Other'))
  NOT VALID;

ALTER TABLE public.results_school
  VALIDATE CONSTRAINT results_school_exam_type_check;

-- Annual average is October + December, divided by two.
DROP TRIGGER IF EXISTS annual_results_average_trigger ON public.annual_results;
CREATE TRIGGER annual_results_average_trigger
BEFORE INSERT OR UPDATE OF subjects ON public.annual_results
FOR EACH ROW
EXECUTE FUNCTION public.calculate_subject_average('october', 'december');

-- Route selected results_school rows into the matching period table.
CREATE OR REPLACE FUNCTION public.sync_results_school_to_period_tables()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
  v_old_table text;
  v_old_month text;
  v_new_table text;
  v_new_month text;
  v_target_id uuid;
  v_subjects jsonb;
  v_subject_key text;
  v_subject_value jsonb;
  v_mark numeric;
BEGIN
  -- First remove the previous month's marks when a source row is changed or deleted.
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    v_old_table := CASE OLD.exam_type
      WHEN 'March' THEN 'terminal_results'
      WHEN 'June' THEN 'terminal_results'
      WHEN 'October' THEN 'annual_results'
      WHEN 'December' THEN 'annual_results'
      ELSE NULL
    END;

    v_old_month := CASE OLD.exam_type
      WHEN 'March' THEN 'march'
      WHEN 'June' THEN 'june'
      WHEN 'October' THEN 'october'
      WHEN 'December' THEN 'december'
      ELSE NULL
    END;

    IF v_old_table IS NOT NULL
       AND OLD.student_number IS NOT NULL
       AND OLD.form IS NOT NULL
       AND OLD.year IS NOT NULL THEN

      IF pg_catalog.jsonb_typeof(COALESCE(OLD.subjects, '{}'::jsonb)) <> 'object' THEN
        RAISE EXCEPTION 'subjects must be a JSON object';
      END IF;

      FOR v_subject_key IN
        SELECT key FROM pg_catalog.jsonb_each(COALESCE(OLD.subjects, '{}'::jsonb))
      LOOP
        EXECUTE pg_catalog.format(
          'UPDATE public.%I
             SET subjects = CASE
               WHEN ((subjects -> $4) - $5 - ''average'') = ''{}''::jsonb
                 THEN subjects - $4
               ELSE pg_catalog.jsonb_set(
                 subjects,
                 ARRAY[$4],
                 (subjects -> $4) - $5 - ''average'',
                 false
               )
             END
           WHERE student_number = $1
             AND form IS NOT DISTINCT FROM $2
             AND year IS NOT DISTINCT FROM $3',
          v_old_table
        )
        USING OLD.student_number, OLD.form, OLD.year, v_subject_key, v_old_month;
      END LOOP;

      EXECUTE pg_catalog.format(
        'DELETE FROM public.%I
          WHERE student_number = $1
            AND form IS NOT DISTINCT FROM $2
            AND year IS NOT DISTINCT FROM $3
            AND subjects = ''{}''::jsonb',
        v_old_table
      )
      USING OLD.student_number, OLD.form, OLD.year;
    END IF;

    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
  END IF;

  -- Other results remain only in results_school.
  v_new_table := CASE NEW.exam_type
    WHEN 'March' THEN 'terminal_results'
    WHEN 'June' THEN 'terminal_results'
    WHEN 'October' THEN 'annual_results'
    WHEN 'December' THEN 'annual_results'
    ELSE NULL
  END;

  v_new_month := CASE NEW.exam_type
    WHEN 'March' THEN 'march'
    WHEN 'June' THEN 'june'
    WHEN 'October' THEN 'october'
    WHEN 'December' THEN 'december'
    ELSE NULL
  END;

  IF v_new_table IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.student_number IS NULL OR NEW.student_name IS NULL
     OR NEW.form IS NULL OR NEW.year IS NULL THEN
    RAISE EXCEPTION 'student_number, student_name, form and year are required for period results';
  END IF;

  IF pg_catalog.jsonb_typeof(COALESCE(NEW.subjects, '{}'::jsonb)) <> 'object' THEN
    RAISE EXCEPTION 'subjects must be a JSON object with subject names and numeric marks';
  END IF;

  -- Lock and merge with the student's existing period record, if present.
  IF v_new_table = 'terminal_results' THEN
    SELECT id, subjects INTO v_target_id, v_subjects
    FROM public.terminal_results
    WHERE student_number = NEW.student_number
      AND form = NEW.form
      AND year = NEW.year
    FOR UPDATE;
  ELSE
    SELECT id, subjects INTO v_target_id, v_subjects
    FROM public.annual_results
    WHERE student_number = NEW.student_number
      AND form = NEW.form
      AND year = NEW.year
    FOR UPDATE;
  END IF;

  v_subjects := COALESCE(v_subjects, '{}'::jsonb);

  FOR v_subject_key, v_subject_value IN
    SELECT key, value
    FROM pg_catalog.jsonb_each(COALESCE(NEW.subjects, '{}'::jsonb))
  LOOP
    IF pg_catalog.jsonb_typeof(v_subject_value) NOT IN ('number', 'string') THEN
      RAISE EXCEPTION 'Mark for subject % must be a number', v_subject_key;
    END IF;

    BEGIN
      v_mark := (v_subject_value #>> '{}')::numeric;
    EXCEPTION WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'Mark for subject % must be numeric', v_subject_key;
    END;

    v_subjects := pg_catalog.jsonb_set(
      v_subjects,
      ARRAY[v_subject_key],
      COALESCE(v_subjects -> v_subject_key, '{}'::jsonb)
        || pg_catalog.jsonb_build_object(v_new_month, v_mark),
      true
    );
  END LOOP;

  IF v_target_id IS NULL THEN
    IF v_new_table = 'terminal_results' THEN
      INSERT INTO public.terminal_results
        (student_number, student_name, form, year, sex, subjects, points, division)
      VALUES
        (NEW.student_number, NEW.student_name, NEW.form, NEW.year, NEW.sex,
         v_subjects, NEW.points, NEW.division);
    ELSE
      INSERT INTO public.annual_results
        (student_number, student_name, form, year, sex, subjects, points, division)
      VALUES
        (NEW.student_number, NEW.student_name, NEW.form, NEW.year, NEW.sex,
         v_subjects, NEW.points, NEW.division);
    END IF;
  ELSE
    IF v_new_table = 'terminal_results' THEN
      UPDATE public.terminal_results
      SET student_name = NEW.student_name,
          sex = NEW.sex,
          subjects = v_subjects,
          points = NEW.points,
          division = NEW.division
      WHERE id = v_target_id;
    ELSE
      UPDATE public.annual_results
      SET student_name = NEW.student_name,
          sex = NEW.sex,
          subjects = v_subjects,
          points = NEW.points,
          division = NEW.division
      WHERE id = v_target_id;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS results_school_route_period_marks ON public.results_school;
CREATE TRIGGER results_school_route_period_marks
AFTER INSERT OR UPDATE OR DELETE ON public.results_school
FOR EACH ROW
EXECUTE FUNCTION public.sync_results_school_to_period_tables();
