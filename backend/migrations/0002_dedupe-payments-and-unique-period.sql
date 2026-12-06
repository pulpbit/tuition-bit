-- Migration 0002: one payment per (student_id, billing_period), applied without data loss.
-- Everything that gets removed from `payments` is first copied into an archive table.

-- 1. Safety net. Nothing is ever truly deleted from this migration.
CREATE TABLE IF NOT EXISTS payments_dedup_archive (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  amount INTEGER NOT NULL,
  payment_date TEXT,
  billing_period TEXT,
  notes TEXT,
  created_at TEXT,
  archived_at TEXT DEFAULT CURRENT_TIMESTAMP,
  archive_reason TEXT
);

-- 2. Copy every duplicate into the archive, keeping the earliest-created row per student+period.
--    Rows with a blank billing_period are left alone (they cannot be safely deduplicated).
INSERT OR IGNORE INTO payments_dedup_archive
  (id, student_id, amount, payment_date, billing_period, notes, created_at, archive_reason)
SELECT p.id, p.student_id, p.amount, p.payment_date, p.billing_period, p.notes, p.created_at,
       'duplicate payment for same student + billing period'
FROM payments p
WHERE COALESCE(p.billing_period, '') <> ''
  AND EXISTS (
    SELECT 1 FROM payments p2
    WHERE p2.student_id = p.student_id
      AND p2.billing_period = p.billing_period
      AND (
        COALESCE(p2.created_at, p2.payment_date) < COALESCE(p.created_at, p.payment_date)
        OR (COALESCE(p2.created_at, p.payment_date) = COALESCE(p.created_at, p.payment_date) AND p2.id < p.id)
      )
  );

-- 3. Only now remove those rows from the live table.
DELETE FROM payments
WHERE id IN (SELECT id FROM payments_dedup_archive);

-- 4. Enforce the rule going forward. Partial index so blank/absent periods are still allowed.
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_student_period_unique
  ON payments(student_id, billing_period)
  WHERE billing_period IS NOT NULL AND billing_period <> '';