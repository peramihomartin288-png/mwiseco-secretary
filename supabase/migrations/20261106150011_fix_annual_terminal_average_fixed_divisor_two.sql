CREATE OR REPLACE FUNCTION public.calculate_total_average()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_total numeric := 0;
  v_count integer := 0;
  v_val numeric;
  v_key text;
  v_val_json jsonb;
  v_first numeric;
  v_second numeric;
  v_first_valid boolean;
  v_second_valid boolean;
BEGIN
  FOR v_key, v_val_json IN
    SELECT * FROM jsonb_each(COALESCE(NEW.subjects, '{}'::jsonb))
  LOOP
    IF TG_TABLE_NAME = 'terminal_results' THEN
      v_first_valid := COALESCE((v_val_json->>'march') ~ '^[0-9]+(\.[0-9]+)?$', false);
      v_second_valid := COALESCE((v_val_json->>'june') ~ '^[0-9]+(\.[0-9]+)?$', false);
      IF v_first_valid OR v_second_valid THEN
        v_first := CASE WHEN v_first_valid THEN (v_val_json->>'march')::numeric ELSE 0 END;
        v_second := CASE WHEN v_second_valid THEN (v_val_json->>'june')::numeric ELSE 0 END;
        v_val := (v_first + v_second) / 2;
      ELSE
        v_val := NULL;
      END IF;
    ELSIF TG_TABLE_NAME = 'annual_results' THEN
      v_first_valid := COALESCE((v_val_json->>'october') ~ '^[0-9]+(\.[0-9]+)?$', false);
      v_second_valid := COALESCE((v_val_json->>'december') ~ '^[0-9]+(\.[0-9]+)?$', false);
      IF v_first_valid OR v_second_valid THEN
        v_first := CASE WHEN v_first_valid THEN (v_val_json->>'october')::numeric ELSE 0 END;
        v_second := CASE WHEN v_second_valid THEN (v_val_json->>'december')::numeric ELSE 0 END;
        v_val := (v_first + v_second) / 2;
      ELSE
        v_val := NULL;
      END IF;
    ELSE
      IF (v_val_json)::text ~ '^[0-9.]+$' THEN
        v_val := (v_val_json)::text::numeric;
      ELSE
        v_val := NULL;
      END IF;
    END IF;

    IF v_val IS NOT NULL THEN
      v_total := v_total + v_val;
      v_count := v_count + 1;
    END IF;
  END LOOP;

  IF v_count > 0 THEN
    NEW.total_average := round(v_total / v_count, 2);
  ELSE
    NEW.total_average := NULL;
  END IF;
  RETURN NEW;
END;
$function$;