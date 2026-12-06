-- Migration 0009: per-tutor billing engine flag.
-- 'enrollment' is the new ledger (the default). 'legacy' is kept as a rollback
-- switch that restores the old money-total calculation. No existing settings,
-- payments, reminders or students are deleted or overwritten.

ALTER TABLE tutor_settings ADD COLUMN billing_engine TEXT NOT NULL DEFAULT 'enrollment';
ALTER TABLE tutor_settings ADD COLUMN ledger_backfilled_at TEXT;

INSERT INTO tutor_settings (tutor_id, plan_type, trial_ends_at, created_at, billing_engine)
SELECT DISTINCT tutor_id, 'trial', NULL, CURRENT_TIMESTAMP, 'enrollment'
FROM students
WHERE tutor_id NOT IN (SELECT tutor_id FROM tutor_settings);
