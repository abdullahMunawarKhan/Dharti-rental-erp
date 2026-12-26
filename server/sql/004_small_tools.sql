-- 004: Small-tools register.
-- One row per physical small tool (sprayer / pump). Staff allocate a tool to a farmer by hand —
-- no farmer signup needed — which flips `status` to 'rented' and stamps the holder, dates and
-- deposit. Returning the tool clears the holder and flips `status` back to 'available'.
-- Safe to re-run (IF NOT EXISTS / ON CONFLICT DO NOTHING).

CREATE TABLE IF NOT EXISTS small_tools (
    id                BIGSERIAL PRIMARY KEY,
    code              TEXT NOT NULL UNIQUE,          -- the tool's own id, e.g. "ST-SP-01"
    name              TEXT NOT NULL,                 -- e.g. "Battery Sprayer — 16L"
    kind              TEXT NOT NULL CHECK (kind IN ('sprayer', 'pump')),
    status            TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'rented')),
    booking_code      TEXT UNIQUE,                   -- unique booking id, set while rented
    farmer_id         BIGINT REFERENCES farmers(id), -- optional link to a registered farmer
    farmer_name       TEXT,                          -- manual holder name (no signup required)
    mobile_no         TEXT,
    rented_on         DATE,                          -- date of rental
    return_due        DATE,                          -- will return till
    deposit_paise     INTEGER NOT NULL DEFAULT 100000 CHECK (deposit_paise >= 0),
    deposit_submitted BOOLEAN NOT NULL DEFAULT FALSE,
    extra_days        INTEGER NOT NULL DEFAULT 0 CHECK (extra_days >= 0),
    note              TEXT,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- a rented tool must carry its holder + dates; an available tool need not
    CONSTRAINT small_tools_rented_fields CHECK (
        status = 'available'
        OR (booking_code IS NOT NULL AND farmer_name IS NOT NULL
            AND rented_on IS NOT NULL AND return_due IS NOT NULL)
    ),
    CONSTRAINT small_tools_return_after_rent CHECK (
        return_due IS NULL OR rented_on IS NULL OR return_due >= rented_on
    )
);

CREATE INDEX IF NOT EXISTS small_tools_status_idx ON small_tools (status);
CREATE INDEX IF NOT EXISTS small_tools_farmer_idx ON small_tools (farmer_id);

INSERT INTO small_tools (code, name, kind) VALUES
    ('ST-SP-01', 'Battery Sprayer — 16L', 'sprayer'),
    ('ST-SP-02', 'Battery Sprayer — 12L', 'sprayer'),
    ('ST-PU-01', 'Water Pump — 1.5 HP', 'pump'),
    ('ST-PU-02', 'Water Pump — 2 HP', 'pump')
ON CONFLICT (code) DO NOTHING;
