-- ============================================================================
-- 007: operator payables (27 Dec)
--
-- When a trip is billed to the farmer, the agency also owes its operator for
-- the work. One row per billed trip records what the operator is due.
--
-- Pay basis (rate = operators.hourly_rate_paise, default Rs 150 / hour):
--   * hourly services (rotavator)  -> unit 'hours': quantity = trip hours
--   * per-acre services            -> unit 'days' : 1 working day = 12 hours,
--                                     so quantity = days and hours = days x 12
-- amount_paise = hours x rate_paise. Status is 'due' until settled.
-- Safe to re-run (IF NOT EXISTS).
-- ============================================================================

CREATE TABLE IF NOT EXISTS operator_billing (
    id           BIGSERIAL PRIMARY KEY,
    booking_id   BIGINT REFERENCES bookings(id),          -- the trip
    operator_id  BIGINT REFERENCES operators(id),
    service      TEXT,                                    -- rotavator | seed_drill | harvester | straw_reaper
    unit         TEXT NOT NULL DEFAULT 'hours' CHECK (unit IN ('hours', 'days')),
    quantity     NUMERIC(8,2) NOT NULL DEFAULT 0 CHECK (quantity >= 0),  -- hours, or days for per-acre
    hours        NUMERIC(8,2) NOT NULL DEFAULT 0 CHECK (hours >= 0),     -- hours basis (days x 12)
    rate_paise   INTEGER NOT NULL DEFAULT 15000 CHECK (rate_paise >= 0), -- Rs 150 / hour
    amount_paise INTEGER NOT NULL DEFAULT 0 CHECK (amount_paise >= 0),   -- hours x rate
    status       TEXT NOT NULL DEFAULT 'due' CHECK (status IN ('due', 'paid')),
    work_date    DATE NOT NULL DEFAULT CURRENT_DATE,
    note         TEXT,
    paid_at      TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS operator_billing_booking_key ON operator_billing (booking_id);
CREATE INDEX IF NOT EXISTS operator_billing_operator_idx ON operator_billing (operator_id);
CREATE INDEX IF NOT EXISTS operator_billing_status_idx ON operator_billing (status);
CREATE INDEX IF NOT EXISTS operator_billing_created_idx ON operator_billing (created_at DESC);
