-- Migration 0005: normalized billing month + soft-void for payments.
-- Existing billing_period values are preserved exactly as they are.

ALTER TABLE payments ADD COLUMN billing_month TEXT;
ALTER TABLE payments ADD COLUMN voided_at TEXT;
ALTER TABLE payments ADD COLUMN voided_reason TEXT;

-- Backfill only the new column. Handles the legacy month-name values in production
-- ("August", "August ", "September", ...) using the payment year.
UPDATE payments
SET billing_month = CASE
  WHEN trim(billing_period) GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]*'
    THEN substr(trim(billing_period), 1, 7)
  WHEN lower(trim(billing_period)) IN ('january', 'jan') THEN substr(payment_date, 1, 4) || '-01'
  WHEN lower(trim(billing_period)) IN ('february', 'feb') THEN substr(payment_date, 1, 4) || '-02'
  WHEN lower(trim(billing_period)) IN ('march', 'mar') THEN substr(payment_date, 1, 4) || '-03'
  WHEN lower(trim(billing_period)) IN ('april', 'apr') THEN substr(payment_date, 1, 4) || '-04'
  WHEN lower(trim(billing_period)) = 'may' THEN substr(payment_date, 1, 4) || '-05'
  WHEN lower(trim(billing_period)) IN ('june', 'jun') THEN substr(payment_date, 1, 4) || '-06'
  WHEN lower(trim(billing_period)) IN ('july', 'jul') THEN substr(payment_date, 1, 4) || '-07'
  WHEN lower(trim(billing_period)) IN ('august', 'aug') THEN substr(payment_date, 1, 4) || '-08'
  WHEN lower(trim(billing_period)) IN ('september', 'sep', 'sept') THEN substr(payment_date, 1, 4) || '-09'
  WHEN lower(trim(billing_period)) IN ('october', 'oct') THEN substr(payment_date, 1, 4) || '-10'
  WHEN lower(trim(billing_period)) IN ('november', 'nov') THEN substr(payment_date, 1, 4) || '-11'
  WHEN lower(trim(billing_period)) IN ('december', 'dec') THEN substr(payment_date, 1, 4) || '-12'
  ELSE NULL
END
WHERE billing_month IS NULL;

CREATE INDEX IF NOT EXISTS idx_payments_student_month
  ON payments(student_id, billing_month);
CREATE INDEX IF NOT EXISTS idx_payments_voided
  ON payments(voided_at);

-- The old unique index kept a voided payment's month locked forever. Replace it
-- with the same protection for active payments only, so a tutor can void a
-- mistake and record the real payment without deleting history.
DROP INDEX IF EXISTS idx_payments_student_period_unique;
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_student_period_active
  ON payments(student_id, billing_period)
  WHERE COALESCE(voided_at, '') = '' AND billing_period <> '';
