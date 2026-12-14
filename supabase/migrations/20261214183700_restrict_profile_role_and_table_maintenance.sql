-- Harden profile self-service updates and remove elevated table privileges.
-- The Secretary admin API uses the service-role proxy for administrative writes.
-- Authenticated users may update their own public profile fields, but never
-- the role column used by private.is_admin() and role-based RLS policies.

REVOKE UPDATE ON TABLE public.profiles FROM authenticated;

GRANT UPDATE (
  full_name,
  subject,
  bio,
  image_url,
  role_en,
  subject_en,
  bio_en,
  forms,
  self_selected_subject_ids,
  self_selected_form_ids
) ON TABLE public.profiles TO authenticated;

-- RLS does not govern TRUNCATE, MAINTAIN, REFERENCES, or TRIGGER privileges.
-- Remove these elevated privileges from existing public tables while
-- preserving ordinary SELECT/INSERT/UPDATE/DELETE grants and their RLS checks.
REVOKE TRUNCATE, MAINTAIN, REFERENCES, TRIGGER
  ON ALL TABLES IN SCHEMA public
  FROM anon, authenticated;

-- Prevent the same elevated privileges from being granted to anon/authenticated
-- on future tables created by the postgres migration owner in public.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE TRUNCATE, MAINTAIN, REFERENCES, TRIGGER
  ON TABLES FROM anon, authenticated;
