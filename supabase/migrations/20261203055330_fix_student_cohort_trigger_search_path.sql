CREATE OR REPLACE FUNCTION public.set_student_cohort_start_year()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_form_name text;
BEGIN
  IF NEW.cohort_start_year IS NULL AND NEW.academic_year ~ '^[0-9]{4}$' THEN
    SELECT name INTO v_form_name FROM public.forms WHERE id = NEW.form_id;
    NEW.cohort_start_year := NEW.academic_year::integer -
      CASE v_form_name
        WHEN 'Form 1' THEN 0
        WHEN 'Form 2' THEN 1
        WHEN 'Form 3' THEN 2
        WHEN 'Form 4' THEN 3
        ELSE 0
      END;
  END IF;
  RETURN NEW;
END;
$function$;
