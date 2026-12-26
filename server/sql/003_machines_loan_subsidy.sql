-- ============================================================================
-- 003: catch-up for `machines` on databases created before the loan/subsidy columns.
--
-- 001_schema.sql defines machines.loan_emi_paise / subsidy_percent / subsidy_status, but
-- CREATE TABLE IF NOT EXISTS does not add columns to a table that already exists, so the
-- live Supabase `machines` table is missing them. These columns are read by the owner
-- dashboard (GET /admin/dashboard: EMIs + subsidy), routers/fleet.py, and 010_seed_demo.sql.
-- Defaults keep existing rows valid (loan 0, subsidy 0 / 'na'). Safe to run again.
-- ============================================================================

ALTER TABLE public.machines ADD COLUMN IF NOT EXISTS loan_emi_paise  INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.machines ADD COLUMN IF NOT EXISTS subsidy_percent NUMERIC(5,2) NOT NULL DEFAULT 0;
ALTER TABLE public.machines ADD COLUMN IF NOT EXISTS subsidy_status  TEXT DEFAULT 'na'
    CHECK (subsidy_status IN ('na', 'pending', 'approved', 'received'));
