-- Table access for the server.
--
-- Newer Supabase projects no longer grant the API roles access to tables
-- created in `public`, so without this the server's service-role key gets
-- "permission denied for table submissions".
--
-- Only service_role is granted: the browser never queries these tables (see
-- 0001_init.sql), so anon and authenticated stay without table access. The
-- "read own" RLS policies remain as a backstop if that ever changes.

grant select, insert, update, delete
  on public.submissions, public.contacts, public.matches, public.reports, public.feedback
  to service_role;

-- Tables added by later migrations get the same access.
alter default privileges in schema public
  grant select, insert, update, delete on tables to service_role;
