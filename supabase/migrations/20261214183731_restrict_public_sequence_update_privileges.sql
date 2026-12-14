-- Prevent untrusted API roles from changing sequence counters directly.
-- USAGE remains available for nextval(); SELECT remains available for currval().
-- UPDATE is only needed for setval(), which is not used by the application.

REVOKE UPDATE ON ALL SEQUENCES IN SCHEMA public
  FROM anon, authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE UPDATE ON SEQUENCES FROM anon, authenticated;
