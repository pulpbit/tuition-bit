-- Migration 0007: audit trail for bulk promotions.

CREATE TABLE IF NOT EXISTS promotion_batches (
  id TEXT PRIMARY KEY,
  tutor_id TEXT NOT NULL,
  effective_date TEXT NOT NULL,
  note TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_promotion_batches_tutor
  ON promotion_batches(tutor_id, effective_date);
