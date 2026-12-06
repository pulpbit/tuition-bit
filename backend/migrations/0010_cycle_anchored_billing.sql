-- Migration 0010: cycle-anchored billing.
--
-- Cycles are now anchored on each family's billing start date (24 Nov -> 23 Dec,
-- 24 Dec -> 23 Jan...) instead of calendar months. A payment names the cycle it settles
-- by that cycle's start date.
--
-- Additive only. Existing payments keep every column they had; they simply gain
-- a NULL cycle_key, which means "not attached to a cycle" and keeps them out of
-- due calculations while preserving them as history.

ALTER TABLE payments ADD COLUMN cycle_key TEXT;

CREATE INDEX IF NOT EXISTS idx_payments_cycle
  ON payments(student_id, cycle_key);
