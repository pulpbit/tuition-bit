-- Migration 0014: tutor-editable reminder preferences.
--
-- `reminder_delay_days` counts from the fee period's end date:
--   0 = same day, 1 = one day later, 2 = two days later (previous behaviour).
-- `reminder_template` NULL means "use the default bilingual template".

ALTER TABLE tutor_settings ADD COLUMN reminder_delay_days INTEGER NOT NULL DEFAULT 2;
ALTER TABLE tutor_settings ADD COLUMN reminder_template TEXT;

-- Mobile notifications. 1 = enabled (when the tutor has subscribed).
ALTER TABLE tutor_settings ADD COLUMN notify_push INTEGER NOT NULL DEFAULT 1;

UPDATE tutor_settings
SET reminder_delay_days = 2
WHERE reminder_delay_days IS NULL OR reminder_delay_days < 0;
