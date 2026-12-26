-- ============================================================================
-- 003: billing quantity on bookings (27 Dec)
--
-- The farmer now states how much work he wants in the service's own billing unit:
--   * rotavator                       -> hours
--   * seed drill / harvester / straw  -> acres
-- Kept as a single non-negative column; the unit is derived from `service`.
-- The tractor is never billed on its own — only the service it pulls.
-- Safe to run again.
-- ============================================================================

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS billing_quantity NUMERIC(8,2);

DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'bookings_billing_quantity_nonneg'
          AND conrelid = 'bookings'::regclass
    ) THEN
        ALTER TABLE bookings
            ADD CONSTRAINT bookings_billing_quantity_nonneg
            CHECK (billing_quantity IS NULL OR billing_quantity >= 0);
    END IF;
END $$;
