-- ============================================================================
-- DHARTI AGRI RENTALS: SUPABASE POSTGRES SCHEMA (source of truth)
--
-- Based on the team's Notion "database tabel schema", corrected. Why each change
-- was made is noted inline with "FIX:" or "ADDED:".
--
-- Architecture (see SPEC.md 1a):
--   * Apps (web, mobile) log in with Supabase Auth and READ live data via Realtime.
--   * ALL WRITES go through FastAPI, which connects as the table owner (bypasses RLS).
--   * RLS has SELECT policies only, so the public key in the apps can never write.
--
-- Rules:
--   1. Money is INTEGER PAISE everywhere (Rs 1,000 = 100000). No GST.
--   2. Operators have no login for now; staff log jobs for them. operators.profile_id
--      lets us add operator login later without a schema change.
--   3. Shared database: never drop. This file is safe to run again (IF NOT EXISTS,
--      DROP POLICY IF EXISTS). Later changes go in new numbered files in server/sql/.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS btree_gist;  -- ADDED: needed for the no-double-booking constraints


-- 1. APP SETTINGS (configurable rates and thresholds) --------------------------
CREATE TABLE IF NOT EXISTS app_settings (
    key         TEXT PRIMARY KEY,
    value_num   NUMERIC NOT NULL,
    description TEXT
);

INSERT INTO app_settings (key, value_num, description) VALUES
    ('rotavator_rate_paise',          100000, 'Rs 1,000 / hour (tractor + rotavator + operator + diesel)'),
    ('seed_drill_rate_paise',          90000, 'Rs 900 / acre'),
    ('harvester_rate_paise',          200000, 'Rs 2,000 / acre'),
    ('straw_reaper_rate_paise',       120000, 'Rs 1,200 / acre (assumed: not in the problem statement)'),
    ('small_tool_daily_rate_paise',    30000, 'Rs 300 / day'),
    ('tool_deposit_paise',            100000, 'Rs 1,000 security deposit'),
    ('late_charge_per_day_paise',      15000, 'Rs 150 / late day (assumed)'),
    ('diesel_price_per_litre_paise',    9500, 'Rs 95 / litre'),
    ('diesel_anomaly_factor',            1.5, 'Flag if L/hr > 1.5x machine average'),
    ('service_interval_hours',           250, 'Default engine hours between services'),
    -- ADDED: group discount is a setting (not given in the problem statement)
    ('group_discount_percent',             0, 'Discount % for group members (assumed)'),
    -- ADDED: travel time is part of every slot (SPEC rule); a fixed table by distance class
    ('travel_same_village_mins',          15, 'Travel when the last job was in the same village'),
    ('travel_same_cluster_mins',          30, 'Travel within the same village cluster'),
    ('travel_other_cluster_mins',         60, 'Travel between clusters')
ON CONFLICT (key) DO NOTHING;


-- 2. VILLAGES --------------------------------------------------------------
-- ADDED: a table instead of free text, so the dashboard can group income by village,
-- smart batching can use the cluster, and bigha size can differ per village.
CREATE TABLE IF NOT EXISTS villages (
    id            BIGSERIAL PRIMARY KEY,
    name          TEXT UNIQUE NOT NULL,
    cluster       TEXT NOT NULL,              -- used for Nearby Smart-Batching and travel time
    bigha_to_acre NUMERIC(6,4),               -- local bigha size; NULL if unknown
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- 3. PROFILES (one per Supabase Auth user) -----------------------------------
-- FIX: role now includes 'farmer' (the mobile app needs farmer login) and 'operator'
-- (for later). Phone is the login: the apps sign in as <phone>@dharti.app.
CREATE TABLE IF NOT EXISTS profiles (
    id         UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    name       TEXT NOT NULL,
    phone      TEXT UNIQUE NOT NULL CHECK (phone ~ '^[0-9]{10}$'),
    role       TEXT NOT NULL CHECK (role IN ('owner', 'staff', 'operator', 'farmer')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- 4. OPERATORS (10 fixed drivers; no login for now) --------------------------
CREATE TABLE IF NOT EXISTS operators (
    id                BIGSERIAL PRIMARY KEY,
    name              TEXT NOT NULL,
    phone             TEXT UNIQUE NOT NULL CHECK (phone ~ '^[0-9]{10}$'),
    status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'on_leave', 'on_duty')),
    hourly_rate_paise INTEGER NOT NULL DEFAULT 15000,  -- Rs 150/hr for payroll
    profile_id        UUID UNIQUE REFERENCES profiles(id) ON DELETE SET NULL,  -- ADDED: operator login later
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- 5. FARMERS AND FIELDS ------------------------------------------------------
CREATE TABLE IF NOT EXISTS farmers (
    id              BIGSERIAL PRIMARY KEY,
    name            TEXT NOT NULL,
    phone           TEXT UNIQUE NOT NULL CHECK (phone ~ '^[0-9]{10}$'),  -- last 10 digits of the caller number
    -- FIX: nullable. A new farmer created from a phone call may not have given a village yet;
    -- NOT NULL would make the voice agent's draft fail.
    village_id      BIGINT REFERENCES villages(id),
    -- ADDED: link to the farmer's login (mobile app). NULL until the farmer signs up.
    profile_id      UUID UNIQUE REFERENCES profiles(id) ON DELETE SET NULL,
    is_group_member BOOLEAN NOT NULL DEFAULT FALSE,
    group_name      TEXT,                     -- e.g. Sarpanch bulk group
    preferred_lang  TEXT NOT NULL DEFAULT 'hi' CHECK (preferred_lang IN ('hi', 'en')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS farmer_fields (
    id             BIGSERIAL PRIMARY KEY,
    farmer_id      BIGINT NOT NULL REFERENCES farmers(id) ON DELETE CASCADE,
    label          TEXT NOT NULL,             -- e.g. "Nadi wala khet"
    village_id     BIGINT REFERENCES villages(id),
    area_acres     NUMERIC(8,2) NOT NULL CHECK (area_acres > 0),
    original_bigha NUMERIC(8,2),              -- what the farmer said, before conversion
    crop           TEXT CHECK (crop IN ('soybean', 'wheat', 'other')),
    map_lat        NUMERIC(10,7),
    map_lng        NUMERIC(10,7),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS farmer_fields_farmer ON farmer_fields (farmer_id);


-- 6. MACHINES ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS machines (
    id                 BIGSERIAL PRIMARY KEY,
    name               TEXT UNIQUE NOT NULL,  -- e.g. "Tractor #1"
    type               TEXT NOT NULL CHECK (type IN ('tractor', 'rotavator', 'seed_drill', 'harvester', 'straw_reaper')),
    has_engine         BOOLEAN NOT NULL DEFAULT FALSE,  -- tractor, harvester: engine hours count up
    engine_hours       NUMERIC(10,2) NOT NULL DEFAULT 0,
    next_service_hours NUMERIC(10,2) NOT NULL DEFAULT 250,
    status             TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'under_repair', 'allocated')),
    loan_emi_paise     INTEGER NOT NULL DEFAULT 0,
    subsidy_percent    NUMERIC(5,2) NOT NULL DEFAULT 0,
    subsidy_status     TEXT DEFAULT 'na' CHECK (subsidy_status IN ('na', 'pending', 'approved', 'received')),
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- 7. CALLS -------------------------------------------------------------------
-- ADDED: every voice call is stored, even if it ends early ("call back needed"), and the
-- owner can start outbound callbacks from it. The voice agent writes here via /agent/ws.
CREATE TABLE IF NOT EXISTS calls (
    id         BIGSERIAL PRIMARY KEY,
    room       TEXT UNIQUE NOT NULL,          -- LiveKit room name
    phone      TEXT NOT NULL,
    farmer_id  BIGINT REFERENCES farmers(id),
    direction  TEXT NOT NULL DEFAULT 'in' CHECK (direction IN ('in', 'out')),
    status     TEXT NOT NULL DEFAULT 'live'
               CHECK (status IN ('live', 'booked', 'callback_needed', 'done')),
    transcript JSONB NOT NULL DEFAULT '[]',
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ended_at   TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS calls_phone ON calls (phone);


-- 8. BOOKINGS ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bookings (
    id               BIGSERIAL PRIMARY KEY,
    -- FIX: nullable while draft. A caller's farmer row may not exist yet; confirming needs it (check below).
    farmer_id        BIGINT REFERENCES farmers(id),
    field_id         BIGINT REFERENCES farmer_fields(id),
    call_id          BIGINT REFERENCES calls(id),   -- ADDED: which call created it
    service          TEXT NOT NULL CHECK (service IN ('rotavator', 'seed_drill', 'harvester', 'straw_reaper', 'small_tool')),
    -- FIX: added 'staff' (entered on the web app)
    source           TEXT NOT NULL DEFAULT 'call'
                     CHECK (source IN ('call', 'missed_call', 'whatsapp_voice', 'app', 'staff', 'sarpanch_bulk')),
    village_id       BIGINT REFERENCES villages(id),  -- FIX: was village_cluster TEXT NOT NULL; cluster comes from villages
    preferred_date   DATE,                     -- ADDED: what the farmer asked for
    details          JSONB NOT NULL DEFAULT '{}',  -- ADDED: what the caller said, unverified (village, size, crop)
    -- Allocated resources (set by staff on confirm)
    machine_id       BIGINT REFERENCES machines(id),   -- tractor or combine harvester
    implement_id     BIGINT REFERENCES machines(id),   -- rotavator / seed drill / straw reaper
    operator_id      BIGINT REFERENCES operators(id),  -- NULL for small_tool
    -- Scheduling
    dispatch_at      TIMESTAMPTZ,              -- ADDED: leaves the yard = scheduled_start - travel time
    scheduled_start  TIMESTAMPTZ,
    scheduled_end    TIMESTAMPTZ,
    -- ADDED: the busy window of the machine, implement and operator, travel included
    slot             TSTZRANGE GENERATED ALWAYS AS (
                         CASE WHEN dispatch_at IS NULL OR scheduled_end IS NULL THEN NULL
                              ELSE tstzrange(dispatch_at, scheduled_end, '[)') END
                     ) STORED,
    estimated_acres   NUMERIC(8,2),
    estimated_hours   NUMERIC(6,2),
    -- ADDED: the quantity the farmer asked for, in the service's billing unit
    -- (hours for rotavator, acres for seed drill / harvester / straw reaper). NULL for unmetered requests.
    billing_quantity  NUMERIC(8,2) CHECK (billing_quantity IS NULL OR billing_quantity >= 0),
    delivery_eta_mins INTEGER,                 -- NULL for small_tool (self-pickup)
    -- FIX: added 'awaiting_farmer' (staff proposed a change; the farmer accepts or rejects in the app)
    status           TEXT NOT NULL DEFAULT 'draft'
                     CHECK (status IN ('draft', 'awaiting_farmer', 'confirmed', 'in_progress', 'done', 'billed', 'cancelled')),
    notes            TEXT,
    created_by       UUID REFERENCES profiles(id),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),  -- request time = fair queue order
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT bookings_times_ordered CHECK (
        scheduled_start IS NULL OR scheduled_end IS NULL OR
        (scheduled_start < scheduled_end AND (dispatch_at IS NULL OR dispatch_at <= scheduled_start))),
    CONSTRAINT bookings_active_has_slot CHECK (
        status NOT IN ('confirmed', 'in_progress') OR (slot IS NOT NULL AND farmer_id IS NOT NULL)),
    CONSTRAINT bookings_machine_not_implement CHECK (
        machine_id IS NULL OR implement_id IS NULL OR machine_id <> implement_id),

    -- ADDED: NO DOUBLE BOOKING. PostgreSQL itself refuses two active bookings that share a
    -- machine, implement or operator at overlapping times. (SPEC: "rules that must be correct")
    CONSTRAINT no_double_machine EXCLUDE USING gist (machine_id WITH =, slot WITH &&)
        WHERE (status IN ('confirmed', 'in_progress')),
    CONSTRAINT no_double_implement EXCLUDE USING gist (implement_id WITH =, slot WITH &&)
        WHERE (status IN ('confirmed', 'in_progress')),
    CONSTRAINT no_double_operator EXCLUDE USING gist (operator_id WITH =, slot WITH &&)
        WHERE (status IN ('confirmed', 'in_progress'))
);
CREATE INDEX IF NOT EXISTS bookings_queue  ON bookings (status, created_at);
CREATE INDEX IF NOT EXISTS bookings_farmer ON bookings (farmer_id);


-- 9. BOOKING CHANGES ---------------------------------------------------------
-- ADDED: staff proposals (farmer accepts/rejects), reassignments, and manual queue jumps.
-- SPEC: "Fair order by request time. Any manual jump needs a reason and is logged."
CREATE TABLE IF NOT EXISTS booking_changes (
    id         BIGSERIAL PRIMARY KEY,
    booking_id BIGINT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    kind       TEXT NOT NULL CHECK (kind IN ('proposed', 'farmer_accepted', 'farmer_rejected',
                                             'reassigned', 'priority_jump', 'edited', 'cancelled')),
    old        JSONB,
    new        JSONB,
    reason     TEXT,
    changed_by UUID REFERENCES profiles(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT priority_jump_needs_reason CHECK (kind <> 'priority_jump' OR reason IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS booking_changes_booking ON booking_changes (booking_id);


-- 10. JOB LOGS (staff logs on behalf of the operator) ------------------------
CREATE TABLE IF NOT EXISTS job_logs (
    id                  BIGSERIAL PRIMARY KEY,
    booking_id          BIGINT UNIQUE NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    operator_id         BIGINT NOT NULL REFERENCES operators(id),
    start_hours         NUMERIC(10,2) NOT NULL,
    end_hours           NUMERIC(10,2),
    area_acres          NUMERIC(8,2),
    photo_path          TEXT,                 -- path in the private Storage bucket job-photos
    logged_by           UUID REFERENCES profiles(id),  -- ADDED: which staff member entered it
    started_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finished_at         TIMESTAMPTZ,
    farmer_confirmed_at TIMESTAMPTZ,
    CONSTRAINT job_hours_forward CHECK (end_hours IS NULL OR end_hours >= start_hours)
);


-- 11. DIESEL LOGS ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS diesel_logs (
    id         BIGSERIAL PRIMARY KEY,
    machine_id BIGINT NOT NULL REFERENCES machines(id),
    booking_id BIGINT REFERENCES bookings(id),
    litres     NUMERIC(8,2) NOT NULL CHECK (litres > 0),
    logged_by  UUID REFERENCES profiles(id),
    logged_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- 12. SMALL TOOLS AND RENTALS (Rs 300/day, Rs 1,000 deposit, self-pickup) ----
CREATE TABLE IF NOT EXISTS tools (
    id         BIGSERIAL PRIMARY KEY,
    name       TEXT UNIQUE NOT NULL,          -- e.g. "Battery Sprayer #1"
    kind       TEXT NOT NULL CHECK (kind IN ('sprayer', 'pump')),
    condition  TEXT NOT NULL DEFAULT 'good',
    status     TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'rented', 'repair')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tool_rentals (
    id                BIGSERIAL PRIMARY KEY,
    tool_id           BIGINT NOT NULL REFERENCES tools(id),
    farmer_id         BIGINT NOT NULL REFERENCES farmers(id),
    booking_id        BIGINT REFERENCES bookings(id),
    deposit_paise     INTEGER NOT NULL DEFAULT 100000,
    out_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    due_at            TIMESTAMPTZ NOT NULL,
    returned_at       TIMESTAMPTZ,
    damage_paise      INTEGER NOT NULL DEFAULT 0 CHECK (damage_paise >= 0),
    late_charge_paise INTEGER NOT NULL DEFAULT 0 CHECK (late_charge_paise >= 0),
    refund_paise      INTEGER NOT NULL DEFAULT 0 CHECK (refund_paise >= 0),
    condition_out     TEXT,
    condition_in      TEXT,
    note              TEXT,
    CONSTRAINT rental_due_after_out CHECK (due_at > out_at)
);
-- ADDED: a tool can only be out with one farmer at a time
CREATE UNIQUE INDEX IF NOT EXISTS tool_one_open_rental ON tool_rentals (tool_id) WHERE returned_at IS NULL;
CREATE INDEX IF NOT EXISTS tool_rentals_farmer ON tool_rentals (farmer_id);


-- 13. INVOICES AND PAYMENTS (the khata) --------------------------------------
CREATE TABLE IF NOT EXISTS invoices (
    id             BIGSERIAL PRIMARY KEY,
    farmer_id      BIGINT NOT NULL REFERENCES farmers(id),
    booking_id     BIGINT REFERENCES bookings(id),
    tool_rental_id BIGINT REFERENCES tool_rentals(id),
    -- ADDED: gross and discount, so the group discount is visible on the bill
    gross_paise    INTEGER NOT NULL CHECK (gross_paise >= 0),
    discount_paise INTEGER NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
    amount_paise   INTEGER NOT NULL CHECK (amount_paise >= 0),
    description    TEXT,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT invoice_amount_math CHECK (amount_paise = gross_paise - discount_paise),
    -- FIX: exactly one of booking / tool rental (was "at least one")
    CONSTRAINT invoice_one_source CHECK (num_nonnulls(booking_id, tool_rental_id) = 1)
);
-- ADDED: never bill the same job or rental twice
CREATE UNIQUE INDEX IF NOT EXISTS invoice_one_per_booking ON invoices (booking_id) WHERE booking_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS invoice_one_per_rental  ON invoices (tool_rental_id) WHERE tool_rental_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS invoices_farmer ON invoices (farmer_id);

CREATE TABLE IF NOT EXISTS payments (
    id           BIGSERIAL PRIMARY KEY,
    invoice_id   BIGINT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
    method       TEXT NOT NULL CHECK (method IN ('cash', 'upi')),
    recorded_by  UUID REFERENCES profiles(id),
    paid_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS payments_invoice ON payments (invoice_id);


-- 14. FLEET HEALTH AND SPARES ------------------------------------------------
CREATE TABLE IF NOT EXISTS breakdowns (
    id          BIGSERIAL PRIMARY KEY,
    machine_id  BIGINT NOT NULL REFERENCES machines(id),
    booking_id  BIGINT REFERENCES bookings(id),
    reported_by UUID REFERENCES profiles(id),
    note        TEXT NOT NULL,
    reported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS repairs (
    id           BIGSERIAL PRIMARY KEY,
    machine_id   BIGINT REFERENCES machines(id),
    tool_id      BIGINT REFERENCES tools(id),
    breakdown_id BIGINT REFERENCES breakdowns(id),
    cost_paise   INTEGER NOT NULL DEFAULT 0 CHECK (cost_paise >= 0),
    note         TEXT,
    repaired_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT repair_one_target CHECK (num_nonnulls(machine_id, tool_id) = 1)  -- FIX: exactly one
);

CREATE TABLE IF NOT EXISTS spare_parts (
    id              BIGSERIAL PRIMARY KEY,
    name            TEXT UNIQUE NOT NULL,     -- e.g. "Harvester Belt"
    machine_type    TEXT NOT NULL,
    stock           INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
    min_stock       INTEGER NOT NULL DEFAULT 2,
    unit_cost_paise INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS spare_usage (
    id            BIGSERIAL PRIMARY KEY,
    spare_part_id BIGINT NOT NULL REFERENCES spare_parts(id),
    repair_id     BIGINT NOT NULL REFERENCES repairs(id) ON DELETE CASCADE,
    qty           INTEGER NOT NULL CHECK (qty > 0),
    cost_paise    INTEGER NOT NULL DEFAULT 0
);


-- 15. HINDI OUTBOX (SMS / WhatsApp queue) ------------------------------------
CREATE TABLE IF NOT EXISTS outbox (
    id         BIGSERIAL PRIMARY KEY,
    farmer_id  BIGINT REFERENCES farmers(id),  -- ADDED: so the farmer's app can show his messages
    phone      TEXT NOT NULL,
    message_hi TEXT NOT NULL,
    category   TEXT NOT NULL DEFAULT 'booking'
               CHECK (category IN ('booking', 'batch_suggest', 'breakdown', 'payment_due', 'weather_advisory')),
    status     TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'failed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    sent_at    TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS outbox_status ON outbox (status);


-- 16. ADVISORIES (weather and government notices per village or cluster) ----
-- ADDED: extra feature from the problem notes.
CREATE TABLE IF NOT EXISTS advisories (
    id          BIGSERIAL PRIMARY KEY,
    village_id  BIGINT REFERENCES villages(id),  -- NULL = whole cluster or everyone
    cluster     TEXT,
    source      TEXT NOT NULL CHECK (source IN ('weather', 'govt')),
    title       TEXT NOT NULL,
    text_hi     TEXT NOT NULL,
    text_en     TEXT,
    valid_until TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- 17. KHATA VIEW -------------------------------------------------------------
-- FIX: security_invoker, so the view obeys RLS (a farmer sees only his own balances).
-- Without it, any logged-in user could read every farmer's dues through the view.
CREATE OR REPLACE VIEW v_invoice_balances WITH (security_invoker = true) AS
SELECT
    i.id,
    i.farmer_id,
    i.booking_id,
    i.tool_rental_id,
    i.amount_paise,
    COALESCE(SUM(p.amount_paise), 0)::INTEGER                  AS paid_paise,
    (i.amount_paise - COALESCE(SUM(p.amount_paise), 0))::INTEGER AS due_paise,
    i.created_at
FROM invoices i
LEFT JOIN payments p ON p.invoice_id = i.id
GROUP BY i.id;


-- 18. ROW-LEVEL SECURITY -----------------------------------------------------
-- ADDED (most important fix): without RLS, anyone with the public key in the apps could
-- read AND change every table. Here: SELECT policies only; writes go through FastAPI.

-- Helpers. SECURITY DEFINER so they can read profiles/farmers without recursing into RLS.
-- NOTE: 002_hardening.sql moves these into schema "private" and recreates the policies.
-- Use private.is_staff() / private.my_farmer_id() in new policies.
CREATE OR REPLACE FUNCTION app_role() RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT role FROM profiles WHERE id = auth.uid()
$$;

CREATE OR REPLACE FUNCTION is_staff() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT COALESCE((SELECT role IN ('owner', 'staff') FROM profiles WHERE id = auth.uid()), FALSE)
$$;

CREATE OR REPLACE FUNCTION my_farmer_id() RETURNS BIGINT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT id FROM farmers WHERE profile_id = auth.uid()
$$;

DO $$
DECLARE t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'app_settings', 'villages', 'profiles', 'operators', 'farmers', 'farmer_fields', 'machines',
        'calls', 'bookings', 'booking_changes', 'job_logs', 'diesel_logs', 'tools', 'tool_rentals',
        'invoices', 'payments', 'breakdowns', 'repairs', 'spare_parts', 'spare_usage', 'outbox', 'advisories'
    ] LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
        -- Apps never write directly, and anonymous users read nothing.
        EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.%I FROM anon, authenticated', t);
        EXECUTE format('REVOKE SELECT ON public.%I FROM anon', t);
    END LOOP;
END $$;
REVOKE SELECT ON v_invoice_balances FROM anon;

-- Readable by every logged-in user (rates, villages, machine availability, tools, advisories)
DROP POLICY IF EXISTS read_all ON app_settings;  CREATE POLICY read_all ON app_settings  FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS read_all ON villages;      CREATE POLICY read_all ON villages      FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS read_all ON machines;      CREATE POLICY read_all ON machines      FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS read_all ON tools;         CREATE POLICY read_all ON tools         FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS read_all ON advisories;    CREATE POLICY read_all ON advisories    FOR SELECT TO authenticated USING (TRUE);

-- Staff only (owner, staff)
DROP POLICY IF EXISTS staff_read ON operators;   CREATE POLICY staff_read ON operators   FOR SELECT TO authenticated USING (is_staff());
DROP POLICY IF EXISTS staff_read ON calls;       CREATE POLICY staff_read ON calls       FOR SELECT TO authenticated USING (is_staff());
DROP POLICY IF EXISTS staff_read ON diesel_logs; CREATE POLICY staff_read ON diesel_logs FOR SELECT TO authenticated USING (is_staff());
DROP POLICY IF EXISTS staff_read ON breakdowns;  CREATE POLICY staff_read ON breakdowns  FOR SELECT TO authenticated USING (is_staff());
DROP POLICY IF EXISTS staff_read ON repairs;     CREATE POLICY staff_read ON repairs     FOR SELECT TO authenticated USING (is_staff());
DROP POLICY IF EXISTS staff_read ON spare_parts; CREATE POLICY staff_read ON spare_parts FOR SELECT TO authenticated USING (is_staff());
DROP POLICY IF EXISTS staff_read ON spare_usage; CREATE POLICY staff_read ON spare_usage FOR SELECT TO authenticated USING (is_staff());

-- Own row or staff
DROP POLICY IF EXISTS own_or_staff ON profiles;
CREATE POLICY own_or_staff ON profiles FOR SELECT TO authenticated USING (id = auth.uid() OR is_staff());

-- A farmer sees only his own rows; staff see all
DROP POLICY IF EXISTS own_or_staff ON farmers;
CREATE POLICY own_or_staff ON farmers FOR SELECT TO authenticated USING (is_staff() OR id = my_farmer_id());
DROP POLICY IF EXISTS own_or_staff ON farmer_fields;
CREATE POLICY own_or_staff ON farmer_fields FOR SELECT TO authenticated USING (is_staff() OR farmer_id = my_farmer_id());
DROP POLICY IF EXISTS own_or_staff ON bookings;
CREATE POLICY own_or_staff ON bookings FOR SELECT TO authenticated USING (is_staff() OR farmer_id = my_farmer_id());
DROP POLICY IF EXISTS own_or_staff ON tool_rentals;
CREATE POLICY own_or_staff ON tool_rentals FOR SELECT TO authenticated USING (is_staff() OR farmer_id = my_farmer_id());
DROP POLICY IF EXISTS own_or_staff ON invoices;
CREATE POLICY own_or_staff ON invoices FOR SELECT TO authenticated USING (is_staff() OR farmer_id = my_farmer_id());
DROP POLICY IF EXISTS own_or_staff ON outbox;
CREATE POLICY own_or_staff ON outbox FOR SELECT TO authenticated USING (is_staff() OR farmer_id = my_farmer_id());
DROP POLICY IF EXISTS own_or_staff ON payments;
CREATE POLICY own_or_staff ON payments FOR SELECT TO authenticated USING (
    is_staff() OR EXISTS (SELECT 1 FROM invoices i WHERE i.id = invoice_id AND i.farmer_id = my_farmer_id()));
DROP POLICY IF EXISTS own_or_staff ON job_logs;
CREATE POLICY own_or_staff ON job_logs FOR SELECT TO authenticated USING (
    is_staff() OR EXISTS (SELECT 1 FROM bookings b WHERE b.id = booking_id AND b.farmer_id = my_farmer_id()));
DROP POLICY IF EXISTS own_or_staff ON booking_changes;
CREATE POLICY own_or_staff ON booking_changes FOR SELECT TO authenticated USING (
    is_staff() OR EXISTS (SELECT 1 FROM bookings b WHERE b.id = booking_id AND b.farmer_id = my_farmer_id()));


-- 19. REALTIME (live updates in the web and mobile apps) ---------------------
-- FIX: safe to run again (the original ADD TABLE fails if a table is already added),
-- and calls + booking_changes added (live "call back needed" list, farmer sees staff proposals).
DO $$
DECLARE t TEXT;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        RETURN;  -- not on Supabase (e.g. a local test database)
    END IF;
    FOREACH t IN ARRAY ARRAY[
        'machines', 'calls', 'bookings', 'booking_changes', 'job_logs', 'tools', 'tool_rentals',
        'invoices', 'payments', 'breakdowns', 'outbox'
    ] LOOP
        IF NOT EXISTS (SELECT 1 FROM pg_publication_tables
                       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t) THEN
            EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
        END IF;
    END LOOP;
END $$;


-- 20. STORAGE: private bucket for job photos ---------------------------------
-- ADDED. The server uploads with the secret key and hands out signed URLs; no client policies needed.
DO $$
BEGIN
    IF to_regclass('storage.buckets') IS NOT NULL THEN
        INSERT INTO storage.buckets (id, name, public) VALUES ('job-photos', 'job-photos', FALSE)
        ON CONFLICT (id) DO NOTHING;
    END IF;
END $$;
