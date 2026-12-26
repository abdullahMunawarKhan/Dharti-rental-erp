-- ============================================================================
-- 006: allow bank transfers as a payment method
--
-- The Billing & Payment console records cash / UPI / bank payments. The original
-- constraint only allowed cash and upi, so widen it here. Safe to re-run.
-- ============================================================================

ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_method_check;
ALTER TABLE payments
    ADD CONSTRAINT payments_method_check CHECK (method IN ('cash', 'upi', 'bank'));
