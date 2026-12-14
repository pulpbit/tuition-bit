-- Migration 0013: subscription plans, per-child limits and onboarding state.
--
-- Additive only. Existing tutors keep every student and payment; a plan only
-- controls whether *new* children can be added. Plans are activated manually by
-- the admin.

ALTER TABLE tutor_settings ADD COLUMN plan_status TEXT NOT NULL DEFAULT 'free';
ALTER TABLE tutor_settings ADD COLUMN student_limit INTEGER NOT NULL DEFAULT 10;
ALTER TABLE tutor_settings ADD COLUMN plan_started_at TEXT;
ALTER TABLE tutor_settings ADD COLUMN plan_expires_at TEXT;
ALTER TABLE tutor_settings ADD COLUMN plan_note TEXT;
ALTER TABLE tutor_settings ADD COLUMN plan_updated_at TEXT;

-- Display name used in reminder signatures and settings.
ALTER TABLE tutor_settings ADD COLUMN display_name TEXT;

-- First-run onboarding. NULL means "not completed yet".
ALTER TABLE tutor_settings ADD COLUMN onboarding_completed_at TEXT;

-- The old billing-engine setup wrote 'trial'. Treat it as the free plan.
UPDATE tutor_settings
SET plan_type = 'free'
WHERE plan_type IS NULL OR plan_type = 'trial';

UPDATE tutor_settings
SET student_limit = 10
WHERE student_limit IS NULL OR student_limit < 1;

-- Audit trail for every manual plan change.
CREATE TABLE IF NOT EXISTS plan_events (
  id TEXT PRIMARY KEY,
  tutor_id TEXT NOT NULL,
  action TEXT NOT NULL, -- 'activate' | 'extend' | 'free' | 'custom'
  from_plan TEXT,
  to_plan TEXT,
  student_limit INTEGER,
  expires_at TEXT,
  note TEXT,
  created_by TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_plan_events_tutor
  ON plan_events(tutor_id, created_at);
