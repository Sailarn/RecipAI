-- Deny-all RLS and no Data API grants on every public table.
--
-- The app connects as the table owner, which bypasses RLS, so none of this
-- changes the app. It keeps the tables closed if the Supabase Data API
-- (anon / authenticated roles) is ever exposed. Applied by hand on
-- production on 2026-12-22; this migration makes it reproducible and is safe
-- to run again. The anon / authenticated roles exist only on Supabase, so the
-- grant changes are skipped on a plain Postgres (local e2e database).

DO $$
DECLARE
  table_record record;
BEGIN
  FOR table_record IN
    SELECT tablename FROM pg_tables WHERE schemaname = 'public'
  LOOP
    EXECUTE format(
      'ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',
      table_record.tablename
    );
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
    AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated')
  THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      REVOKE ALL ON TABLES FROM anon, authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      REVOKE ALL ON SEQUENCES FROM anon, authenticated;
  END IF;
END $$;
