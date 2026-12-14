
-- 1) Remove unrestricted public write policies. Keep existing public SELECT policies.
DROP POLICY IF EXISTS "Public can manage announcements" ON public.announcements;
DROP POLICY IF EXISTS "Public can manage events" ON public.events;
DROP POLICY IF EXISTS "Public can manage exam_centres" ON public.exam_centres;
DROP POLICY IF EXISTS "Public can manage forms" ON public.forms;
DROP POLICY IF EXISTS "Public can manage library" ON public.library;
DROP POLICY IF EXISTS "Public can manage messages" ON public.messages;
DROP POLICY IF EXISTS "Public can manage profiles" ON public.profiles;
DROP POLICY IF EXISTS "Public can manage report info" ON public.report_info;
DROP POLICY IF EXISTS "Public can manage results_necta" ON public.results_necta;
DROP POLICY IF EXISTS "Public can manage results_school" ON public.results_school;
DROP POLICY IF EXISTS "Public can manage settings" ON public.settings;
DROP POLICY IF EXISTS "Public can manage subjects" ON public.subjects;

-- 2) Never expose the legacy admin email/password table through the Data API.
DROP POLICY IF EXISTS "Allow public read admin_settings" ON public.admin_settings;
REVOKE ALL ON TABLE public.admin_settings FROM anon, authenticated;

-- 3) Restrict admin checks to signed-in users.
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- 4) Profiles: public may read public profile fields, users may edit their own profile,
-- admins may manage profiles. Prevent users from promoting themselves to Admin/Secretary.
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users and admins can update profiles"
ON public.profiles FOR UPDATE TO authenticated
USING (id = (SELECT auth.uid()) OR (SELECT public.is_admin()))
WITH CHECK (id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

CREATE POLICY "Admins can insert profiles"
ON public.profiles FOR INSERT TO authenticated
WITH CHECK ((SELECT public.is_admin()));

CREATE POLICY "Admins can delete profiles"
ON public.profiles FOR DELETE TO authenticated
USING ((SELECT public.is_admin()));

CREATE OR REPLACE FUNCTION public.protect_profile_role_changes()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $function$
BEGIN
  -- Trusted SQL/service maintenance without an end-user JWT remains possible.
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.role IN ('Admin', 'Secretary') AND NOT public.is_admin() THEN
      RAISE EXCEPTION 'Only an existing administrator can assign privileged roles'
        USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.role IS DISTINCT FROM OLD.role AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only an existing administrator can change profile roles'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS protect_profile_role_changes ON public.profiles;
CREATE TRIGGER protect_profile_role_changes
BEFORE INSERT OR UPDATE OF role ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.protect_profile_role_changes();

-- 5) Preserve teacher permissions, but require either teacher or administrator status.
DROP POLICY IF EXISTS "Teachers can insert annual results" ON public.annual_results;
DROP POLICY IF EXISTS "Teachers can update annual results" ON public.annual_results;
DROP POLICY IF EXISTS "Teachers can delete annual results" ON public.annual_results;
DROP POLICY IF EXISTS "Teachers can read annual results" ON public.annual_results;
CREATE POLICY "Teachers and admins can read annual results"
ON public.annual_results FOR SELECT TO authenticated
USING ((SELECT public.is_admin()) OR EXISTS (
  SELECT 1 FROM public.profiles p
  WHERE p.id = (SELECT auth.uid()) AND p.role = 'Mwalimu'
));
CREATE POLICY "Teachers and admins can insert annual results"
ON public.annual_results FOR INSERT TO authenticated
WITH CHECK ((SELECT public.is_admin()) OR EXISTS (
  SELECT 1 FROM public.profiles p
  WHERE p.id = (SELECT auth.uid()) AND p.role = 'Mwalimu'
));
CREATE POLICY "Teachers and admins can update annual results"
ON public.annual_results FOR UPDATE TO authenticated
USING ((SELECT public.is_admin()) OR EXISTS (
  SELECT 1 FROM public.profiles p
  WHERE p.id = (SELECT auth.uid()) AND p.role = 'Mwalimu'
))
WITH CHECK ((SELECT public.is_admin()) OR EXISTS (
  SELECT 1 FROM public.profiles p
  WHERE p.id = (SELECT auth.uid()) AND p.role = 'Mwalimu'
));
CREATE POLICY "Teachers and admins can delete annual results"
ON public.annual_results FOR DELETE TO authenticated
USING ((SELECT public.is_admin()) OR EXISTS (
  SELECT 1 FROM public.profiles p
  WHERE p.id = (SELECT auth.uid()) AND p.role = 'Mwalimu'
));

DROP POLICY IF EXISTS "Teachers can insert terminal results" ON public.terminal_results;
DROP POLICY IF EXISTS "Teachers can update terminal results" ON public.terminal_results;
DROP POLICY IF EXISTS "Teachers can delete terminal results" ON public.terminal_results;
DROP POLICY IF EXISTS "Teachers can read terminal results" ON public.terminal_results;
CREATE POLICY "Teachers and admins can read terminal results"
ON public.terminal_results FOR SELECT TO authenticated
USING ((SELECT public.is_admin()) OR EXISTS (
  SELECT 1 FROM public.profiles p
  WHERE p.id = (SELECT auth.uid()) AND p.role = 'Mwalimu'
));
CREATE POLICY "Teachers and admins can insert terminal results"
ON public.terminal_results FOR INSERT TO authenticated
WITH CHECK ((SELECT public.is_admin()) OR EXISTS (
  SELECT 1 FROM public.profiles p
  WHERE p.id = (SELECT auth.uid()) AND p.role = 'Mwalimu'
));
CREATE POLICY "Teachers and admins can update terminal results"
ON public.terminal_results FOR UPDATE TO authenticated
USING ((SELECT public.is_admin()) OR EXISTS (
  SELECT 1 FROM public.profiles p
  WHERE p.id = (SELECT auth.uid()) AND p.role = 'Mwalimu'
))
WITH CHECK ((SELECT public.is_admin()) OR EXISTS (
  SELECT 1 FROM public.profiles p
  WHERE p.id = (SELECT auth.uid()) AND p.role = 'Mwalimu'
));
CREATE POLICY "Teachers and admins can delete terminal results"
ON public.terminal_results FOR DELETE TO authenticated
USING ((SELECT public.is_admin()) OR EXISTS (
  SELECT 1 FROM public.profiles p
  WHERE p.id = (SELECT auth.uid()) AND p.role = 'Mwalimu'
));

-- Teacher-managed reference/result tables: replace old predicates with an admin OR.
DO $do$
DECLARE t text;
DECLARE op text;
BEGIN
  FOREACH t IN ARRAY ARRAY['exam_centres','forms','results_necta','subjects'] LOOP
    FOREACH op IN ARRAY ARRAY['insert','update','delete'] LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I',
        CASE op
          WHEN 'insert' THEN 'Teachers can insert ' || t
          WHEN 'update' THEN 'Teachers can update ' || t
          ELSE 'Teachers can delete ' || t
        END, t);
    END LOOP;
    EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_admin()) OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = (SELECT auth.uid()) AND p.role = ''Mwalimu''))',
      'Teachers and admins can insert ' || t, t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING ((SELECT public.is_admin()) OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = (SELECT auth.uid()) AND p.role = ''Mwalimu'')) WITH CHECK ((SELECT public.is_admin()) OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = (SELECT auth.uid()) AND p.role = ''Mwalimu''))',
      'Teachers and admins can update ' || t, t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING ((SELECT public.is_admin()) OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = (SELECT auth.uid()) AND p.role = ''Mwalimu''))',
      'Teachers and admins can delete ' || t, t);
  END LOOP;
END
$do$;

-- 6) Admin-only writes for management tables. Public SELECT policies remain read-only.
DO $do$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'announcements','events','library','report_info','results_school','settings'
  ] LOOP
    EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_admin()))',
      'Admins can insert ' || t, t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()))',
      'Admins can update ' || t, t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING ((SELECT public.is_admin()))',
      'Admins can delete ' || t, t);
  END LOOP;
END
$do$;

-- report_info was previously readable only because its ALL policy was public.
CREATE POLICY "Public read access for report_info"
ON public.report_info FOR SELECT TO anon, authenticated USING (true);

-- Messages: visitors can submit contact messages; only admins can read/manage them.
CREATE POLICY "Admins can read messages"
ON public.messages FOR SELECT TO authenticated
USING ((SELECT public.is_admin()));
CREATE POLICY "Admins can update messages"
ON public.messages FOR UPDATE TO authenticated
USING ((SELECT public.is_admin()))
WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY "Admins can delete messages"
ON public.messages FOR DELETE TO authenticated
USING ((SELECT public.is_admin()));

-- 7) Restrict storage metrics RPC to administrators only.
CREATE OR REPLACE FUNCTION public.get_storage_usage_metrics()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, storage, pg_temp
AS $function$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Administrator access required' USING ERRCODE = '42501';
  END IF;

  RETURN (
    SELECT jsonb_build_object(
      'database_bytes', pg_database_size(current_database()),
      'supabase_storage_bytes',
        COALESCE((SELECT SUM((metadata->>'size')::bigint)
                  FROM storage.objects WHERE metadata ? 'size'), 0),
      'supabase_storage_files', (SELECT COUNT(*) FROM storage.objects),
      'supabase_storage_buckets', (SELECT COUNT(*) FROM storage.buckets)
    )
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.get_storage_usage_metrics() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_storage_usage_metrics() TO authenticated;

-- 8) Pin function search_path to remove mutable-search-path warnings.
ALTER FUNCTION public.calculate_total_average() SET search_path = public, pg_temp;
ALTER FUNCTION public.get_subject_rankings(text, text, text, text) SET search_path = public, pg_temp;
ALTER FUNCTION public.get_student_overall_rank(text, text, text, text) SET search_path = public, pg_temp;

-- 9) Add the missing FK index and remove one of the identical unique constraints.
CREATE INDEX IF NOT EXISTS announcements_author_id_idx
ON public.announcements(author_id);
ALTER TABLE public.report_info
DROP CONSTRAINT IF EXISTS report_info_form_exam_year_unique;
