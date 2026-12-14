
-- Independent publication controls for each exam sitting.
ALTER TABLE public.terminal_results
  ADD COLUMN IF NOT EXISTS march_published boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS june_published boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS march_published_at timestamptz,
  ADD COLUMN IF NOT EXISTS june_published_at timestamptz;

ALTER TABLE public.annual_results
  ADD COLUMN IF NOT EXISTS october_published boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS december_published boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS october_published_at timestamptz,
  ADD COLUMN IF NOT EXISTS december_published_at timestamptz;

CREATE OR REPLACE FUNCTION public.set_period_result_publication_timestamps()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_TABLE_NAME = 'terminal_results' THEN
    IF NEW.march_published THEN
      IF TG_OP = 'INSERT' OR NOT OLD.march_published OR NEW.march_published_at IS NULL THEN
        NEW.march_published_at := pg_catalog.now();
      END IF;
    ELSE
      NEW.march_published_at := NULL;
    END IF;

    IF NEW.june_published THEN
      IF TG_OP = 'INSERT' OR NOT OLD.june_published OR NEW.june_published_at IS NULL THEN
        NEW.june_published_at := pg_catalog.now();
      END IF;
    ELSE
      NEW.june_published_at := NULL;
    END IF;

  ELSIF TG_TABLE_NAME = 'annual_results' THEN
    IF NEW.october_published THEN
      IF TG_OP = 'INSERT' OR NOT OLD.october_published OR NEW.october_published_at IS NULL THEN
        NEW.october_published_at := pg_catalog.now();
      END IF;
    ELSE
      NEW.october_published_at := NULL;
    END IF;

    IF NEW.december_published THEN
      IF TG_OP = 'INSERT' OR NOT OLD.december_published OR NEW.december_published_at IS NULL THEN
        NEW.december_published_at := pg_catalog.now();
      END IF;
    ELSE
      NEW.december_published_at := NULL;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS terminal_results_publication_timestamp_trigger ON public.terminal_results;
CREATE TRIGGER terminal_results_publication_timestamp_trigger
BEFORE INSERT OR UPDATE ON public.terminal_results
FOR EACH ROW EXECUTE FUNCTION public.set_period_result_publication_timestamps();

DROP TRIGGER IF EXISTS annual_results_publication_timestamp_trigger ON public.annual_results;
CREATE TRIGGER annual_results_publication_timestamp_trigger
BEFORE INSERT OR UPDATE ON public.annual_results
FOR EACH ROW EXECUTE FUNCTION public.set_period_result_publication_timestamps();

-- Students must read the publication-safe views, not the raw storage tables.
DROP POLICY IF EXISTS "Public can read terminal results" ON public.terminal_results;
DROP POLICY IF EXISTS "Public can read annual results" ON public.annual_results;

DROP POLICY IF EXISTS "Teachers can read terminal results" ON public.terminal_results;
CREATE POLICY "Teachers can read terminal results"
ON public.terminal_results FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.id = (SELECT auth.uid())
      AND profiles.role = 'Mwalimu'
  )
);

DROP POLICY IF EXISTS "Teachers can read annual results" ON public.annual_results;
CREATE POLICY "Teachers can read annual results"
ON public.annual_results FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.id = (SELECT auth.uid())
      AND profiles.role = 'Mwalimu'
  )
);

-- These views expose only the month(s) that have explicitly been published.
CREATE OR REPLACE VIEW public.student_terminal_results
WITH (security_invoker = false)
AS
SELECT
  tr.id,
  tr.student_number,
  tr.student_name,
  tr.form,
  tr.year,
  tr.sex,
  (
    SELECT COALESCE(
      pg_catalog.jsonb_object_agg(s.key,
        CASE
          WHEN tr.march_published AND tr.june_published
            THEN s.value
          WHEN tr.march_published
            THEN CASE WHEN s.value ? 'march' THEN pg_catalog.jsonb_build_object('march', s.value -> 'march') ELSE '{}'::jsonb END
          WHEN tr.june_published
            THEN CASE WHEN s.value ? 'june' THEN pg_catalog.jsonb_build_object('june', s.value -> 'june') ELSE '{}'::jsonb END
          ELSE '{}'::jsonb
        END
      ) FILTER (
        WHERE (tr.march_published AND s.value ? 'march')
           OR (tr.june_published AND s.value ? 'june')
      ),
      '{}'::jsonb
    )
    FROM pg_catalog.jsonb_each(COALESCE(tr.subjects, '{}'::jsonb)) AS s(key, value)
  ) AS subjects,
  CASE WHEN tr.march_published AND tr.june_published THEN tr.points ELSE NULL END AS points,
  CASE WHEN tr.march_published AND tr.june_published THEN tr.division ELSE NULL END AS division,
  tr.march_published,
  tr.march_published_at,
  tr.june_published,
  tr.june_published_at,
  tr.created_at
FROM public.terminal_results tr
WHERE tr.march_published OR tr.june_published;

CREATE OR REPLACE VIEW public.student_annual_results
WITH (security_invoker = false)
AS
SELECT
  ar.id,
  ar.student_number,
  ar.student_name,
  ar.form,
  ar.year,
  ar.sex,
  (
    SELECT COALESCE(
      pg_catalog.jsonb_object_agg(s.key,
        CASE
          WHEN ar.october_published AND ar.december_published
            THEN s.value
          WHEN ar.october_published
            THEN CASE WHEN s.value ? 'october' THEN pg_catalog.jsonb_build_object('october', s.value -> 'october') ELSE '{}'::jsonb END
          WHEN ar.december_published
            THEN CASE WHEN s.value ? 'december' THEN pg_catalog.jsonb_build_object('december', s.value -> 'december') ELSE '{}'::jsonb END
          ELSE '{}'::jsonb
        END
      ) FILTER (
        WHERE (ar.october_published AND s.value ? 'october')
           OR (ar.december_published AND s.value ? 'december')
      ),
      '{}'::jsonb
    )
    FROM pg_catalog.jsonb_each(COALESCE(ar.subjects, '{}'::jsonb)) AS s(key, value)
  ) AS subjects,
  CASE WHEN ar.october_published AND ar.december_published THEN ar.points ELSE NULL END AS points,
  CASE WHEN ar.october_published AND ar.december_published THEN ar.division ELSE NULL END AS division,
  ar.october_published,
  ar.october_published_at,
  ar.december_published,
  ar.december_published_at,
  ar.created_at
FROM public.annual_results ar
WHERE ar.october_published OR ar.december_published;

GRANT SELECT ON public.student_terminal_results TO anon, authenticated;
GRANT SELECT ON public.student_annual_results TO anon, authenticated;
