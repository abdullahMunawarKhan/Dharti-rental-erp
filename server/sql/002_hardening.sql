-- ============================================================================
-- 002: fixes from Supabase's security and performance advisors (26 Dec)
--
-- 1. The RLS helper functions were SECURITY DEFINER in the public schema, so anyone could
--    call them through the API (/rest/v1/rpc/...). Moved to schema "private", which the API
--    does not expose. Only signed-in users may execute them (RLS policies need that).
-- 2. Policies call the helpers as (SELECT ...), so Postgres evaluates them once per query,
--    not once per row (advisor: auth_rls_initplan).
-- 3. Extension btree_gist moved out of public into the extensions schema.
-- Safe to run again.
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated;

CREATE OR REPLACE FUNCTION private.app_role() RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT role FROM public.profiles WHERE id = auth.uid()
$$;

CREATE OR REPLACE FUNCTION private.is_staff() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT COALESCE((SELECT role IN ('owner', 'staff') FROM public.profiles WHERE id = auth.uid()), FALSE)
$$;

CREATE OR REPLACE FUNCTION private.my_farmer_id() RETURNS BIGINT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT id FROM public.farmers WHERE profile_id = auth.uid()
$$;

REVOKE ALL ON FUNCTION private.app_role(), private.is_staff(), private.my_farmer_id() FROM PUBLIC;
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE 'REVOKE ALL ON FUNCTION private.app_role(), private.is_staff(), private.my_farmer_id() FROM anon';
    END IF;
END $$;
GRANT EXECUTE ON FUNCTION private.app_role(), private.is_staff(), private.my_farmer_id() TO authenticated;

-- Recreate every policy on the private helpers ------------------------------
DROP POLICY IF EXISTS staff_read ON operators;   CREATE POLICY staff_read ON operators   FOR SELECT TO authenticated USING ((SELECT private.is_staff()));
DROP POLICY IF EXISTS staff_read ON calls;       CREATE POLICY staff_read ON calls       FOR SELECT TO authenticated USING ((SELECT private.is_staff()));
DROP POLICY IF EXISTS staff_read ON diesel_logs; CREATE POLICY staff_read ON diesel_logs FOR SELECT TO authenticated USING ((SELECT private.is_staff()));
DROP POLICY IF EXISTS staff_read ON breakdowns;  CREATE POLICY staff_read ON breakdowns  FOR SELECT TO authenticated USING ((SELECT private.is_staff()));
DROP POLICY IF EXISTS staff_read ON repairs;     CREATE POLICY staff_read ON repairs     FOR SELECT TO authenticated USING ((SELECT private.is_staff()));
DROP POLICY IF EXISTS staff_read ON spare_parts; CREATE POLICY staff_read ON spare_parts FOR SELECT TO authenticated USING ((SELECT private.is_staff()));
DROP POLICY IF EXISTS staff_read ON spare_usage; CREATE POLICY staff_read ON spare_usage FOR SELECT TO authenticated USING ((SELECT private.is_staff()));

DROP POLICY IF EXISTS own_or_staff ON profiles;
CREATE POLICY own_or_staff ON profiles FOR SELECT TO authenticated
    USING (id = (SELECT auth.uid()) OR (SELECT private.is_staff()));

DROP POLICY IF EXISTS own_or_staff ON farmers;
CREATE POLICY own_or_staff ON farmers FOR SELECT TO authenticated
    USING ((SELECT private.is_staff()) OR id = (SELECT private.my_farmer_id()));
DROP POLICY IF EXISTS own_or_staff ON farmer_fields;
CREATE POLICY own_or_staff ON farmer_fields FOR SELECT TO authenticated
    USING ((SELECT private.is_staff()) OR farmer_id = (SELECT private.my_farmer_id()));
DROP POLICY IF EXISTS own_or_staff ON bookings;
CREATE POLICY own_or_staff ON bookings FOR SELECT TO authenticated
    USING ((SELECT private.is_staff()) OR farmer_id = (SELECT private.my_farmer_id()));
DROP POLICY IF EXISTS own_or_staff ON tool_rentals;
CREATE POLICY own_or_staff ON tool_rentals FOR SELECT TO authenticated
    USING ((SELECT private.is_staff()) OR farmer_id = (SELECT private.my_farmer_id()));
DROP POLICY IF EXISTS own_or_staff ON invoices;
CREATE POLICY own_or_staff ON invoices FOR SELECT TO authenticated
    USING ((SELECT private.is_staff()) OR farmer_id = (SELECT private.my_farmer_id()));
DROP POLICY IF EXISTS own_or_staff ON outbox;
CREATE POLICY own_or_staff ON outbox FOR SELECT TO authenticated
    USING ((SELECT private.is_staff()) OR farmer_id = (SELECT private.my_farmer_id()));
DROP POLICY IF EXISTS own_or_staff ON payments;
CREATE POLICY own_or_staff ON payments FOR SELECT TO authenticated USING (
    (SELECT private.is_staff()) OR EXISTS (
        SELECT 1 FROM invoices i WHERE i.id = invoice_id AND i.farmer_id = (SELECT private.my_farmer_id())));
DROP POLICY IF EXISTS own_or_staff ON job_logs;
CREATE POLICY own_or_staff ON job_logs FOR SELECT TO authenticated USING (
    (SELECT private.is_staff()) OR EXISTS (
        SELECT 1 FROM bookings b WHERE b.id = booking_id AND b.farmer_id = (SELECT private.my_farmer_id())));
DROP POLICY IF EXISTS own_or_staff ON booking_changes;
CREATE POLICY own_or_staff ON booking_changes FOR SELECT TO authenticated USING (
    (SELECT private.is_staff()) OR EXISTS (
        SELECT 1 FROM bookings b WHERE b.id = booking_id AND b.farmer_id = (SELECT private.my_farmer_id())));

-- Nothing uses the public helpers any more
DROP FUNCTION IF EXISTS public.app_role();
DROP FUNCTION IF EXISTS public.is_staff();
DROP FUNCTION IF EXISTS public.my_farmer_id();

-- Move btree_gist out of public (constraints keep working: they reference operators by id)
CREATE SCHEMA IF NOT EXISTS extensions;
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace
               WHERE e.extname = 'btree_gist' AND n.nspname = 'public') THEN
        ALTER EXTENSION btree_gist SET SCHEMA extensions;
    END IF;
END $$;
