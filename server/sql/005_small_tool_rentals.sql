-- ============================================================================
-- 005: small-tool rent history (27 Dec)
--
-- Every time a rented small tool is handed back, the completed rental is logged
-- here as a permanent bill so earnings can be totalled later. The register row
-- (`small_tools`) is wiped clean on return, so this table is the only record of
-- who held which tool, for how many days, and how much it billed.
--
-- Billing: (planned days + extra days) x daily rate, where planned days =
-- return_due - rented_on and the rate comes from app_settings
-- `small_tool_daily_rate_paise` (default Rs 300 / day).
-- Safe to re-run (IF NOT EXISTS).
-- ============================================================================

CREATE TABLE IF NOT EXISTS small_tool_rentals (
    id                 BIGSERIAL PRIMARY KEY,
    booking_code       TEXT NOT NULL,                 -- renting id, e.g. "ST-20261227-3F9A"
    tool_id            BIGINT REFERENCES small_tools(id),
    tool_code          TEXT NOT NULL,                 -- e.g. "ST-SP-01" (snapshot)
    tool_name          TEXT NOT NULL,                 -- e.g. "Battery Sprayer — 16L" (snapshot)
    farmer_id          BIGINT REFERENCES farmers(id),
    farmer_name        TEXT NOT NULL,
    mobile_no          TEXT,
    rented_on          DATE NOT NULL,
    return_due         DATE,                          -- planned return date
    returned_on        DATE NOT NULL,                 -- actual return date
    billed_days        INTEGER NOT NULL CHECK (billed_days >= 1),
    extra_days         INTEGER NOT NULL DEFAULT 0 CHECK (extra_days >= 0),
    daily_rate_paise   INTEGER NOT NULL CHECK (daily_rate_paise >= 0),
    bill_paise         INTEGER NOT NULL CHECK (bill_paise >= 0), -- billed_days x rate
    deposit_paise      INTEGER NOT NULL DEFAULT 100000,
    deposit_submitted  BOOLEAN NOT NULL DEFAULT FALSE,
    note               TEXT,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS small_tool_rentals_booking_idx ON small_tool_rentals (booking_code);
CREATE INDEX IF NOT EXISTS small_tool_rentals_tool_idx ON small_tool_rentals (tool_id);
CREATE INDEX IF NOT EXISTS small_tool_rentals_created_idx ON small_tool_rentals (created_at DESC);
