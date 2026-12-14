-- Migration 0016: admin replies to tutor feedback.
-- Additive only; existing feedback rows are untouched.

ALTER TABLE feedback ADD COLUMN admin_reply TEXT;
ALTER TABLE feedback ADD COLUMN replied_at TEXT;
ALTER TABLE feedback ADD COLUMN replied_by TEXT;

CREATE INDEX IF NOT EXISTS idx_feedback_replied
  ON feedback(replied_at);
