-- Fresh-install schema for Tuition Bit.
--
-- Production databases are upgraded with the numbered files in `migrations/`.
-- This file is only for a brand-new database and is kept additive/safe so it can
-- be re-run without destroying anything.

CREATE TABLE IF NOT EXISTS students (
  id TEXT PRIMARY KEY,
  tutor_id TEXT NOT NULL, -- Clerk Organization ID or User ID
  name TEXT NOT NULL,
  class_name TEXT NOT NULL,
  school TEXT NOT NULL,
  board TEXT,
  whatsapp TEXT,
  monthly_fee INTEGER NOT NULL,
  joining_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active', -- 'active' | 'on_leave' | 'left'
  reminder_count INTEGER NOT NULL DEFAULT 0,
  last_reminder_at TEXT,
  archived_at TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_students_tutor ON students(tutor_id);
CREATE INDEX IF NOT EXISTS idx_students_status ON students(tutor_id, status);
CREATE INDEX IF NOT EXISTS idx_students_archived ON students(archived_at);

CREATE TABLE IF NOT EXISTS fees_cycles (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  month INTEGER NOT NULL,
  year INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  status TEXT NOT NULL, -- 'paid', 'pending', 'overdue'
  due_date TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_fees_student ON fees_cycles(student_id);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  amount INTEGER NOT NULL,
  payment_date TEXT NOT NULL,
  billing_period TEXT NOT NULL, -- display value, e.g. '2026-10' or a legacy 'October'
  billing_month TEXT, -- normalized `YYYY-MM`
  payment_mode TEXT NOT NULL DEFAULT 'Cash', -- 'Cash' | 'Online'
  notes TEXT,
  voided_at TEXT,
  voided_reason TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_payments_student ON payments(student_id);
CREATE INDEX IF NOT EXISTS idx_payments_student_month ON payments(student_id, billing_month);
CREATE INDEX IF NOT EXISTS idx_payments_voided ON payments(voided_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_student_period_active
  ON payments(student_id, billing_period)
  WHERE COALESCE(voided_at, '') = '' AND billing_period <> '';

CREATE TABLE IF NOT EXISTS student_members (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  name TEXT NOT NULL,
  class_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active', -- 'active' | 'on_leave' | 'left' | 'graduated'
  joined_on TEXT,
  left_on TEXT,
  notes TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_members_student ON student_members(student_id);
CREATE INDEX IF NOT EXISTS idx_members_status ON student_members(status);

CREATE TABLE IF NOT EXISTS student_enrollments (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT,
  end_reason TEXT, -- 'leave' | 'left' | 'promoted' | 'closed'
  monthly_fee INTEGER NOT NULL,
  class_snapshot TEXT,
  expected_return_date TEXT,
  promotion_batch_id TEXT,
  review_status TEXT NOT NULL DEFAULT 'confirmed', -- 'confirmed' | 'needs_review'
  review_note TEXT,
  notes TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_enrollments_student ON student_enrollments(student_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_dates ON student_enrollments(student_id, start_date);
CREATE UNIQUE INDEX IF NOT EXISTS idx_enrollments_one_active
  ON student_enrollments(student_id)
  WHERE end_date IS NULL;

CREATE TABLE IF NOT EXISTS attendance (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  date TEXT NOT NULL,
  status TEXT NOT NULL, -- 'present' | 'absent'
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tutor_settings (
  tutor_id TEXT PRIMARY KEY,
  plan_type TEXT DEFAULT 'trial',
  trial_ends_at TEXT,
  billing_engine TEXT NOT NULL DEFAULT 'enrollment', -- 'enrollment' | 'legacy'
  ledger_backfilled_at TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS fee_reminders (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  due_date TEXT NOT NULL,
  reminder_number INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'pending',
  message TEXT NOT NULL,
  student_name TEXT NOT NULL,
  parent_name TEXT,
  whatsapp TEXT,
  monthly_fee INTEGER NOT NULL,
  billing_month TEXT,
  cleared_at TEXT,
  source TEXT NOT NULL DEFAULT 'auto', -- 'manual' | 'auto' | 'legacy'
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  sent_at TEXT,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_reminders_org ON fee_reminders(org_id);
CREATE INDEX IF NOT EXISTS idx_reminders_student ON fee_reminders(student_id);
CREATE INDEX IF NOT EXISTS idx_reminders_status ON fee_reminders(status);
CREATE INDEX IF NOT EXISTS idx_reminders_student_month
  ON fee_reminders(org_id, student_id, billing_month, status);

CREATE TABLE IF NOT EXISTS promotion_batches (
  id TEXT PRIMARY KEY,
  tutor_id TEXT NOT NULL,
  effective_date TEXT NOT NULL,
  note TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_promotion_batches_tutor
  ON promotion_batches(tutor_id, effective_date);

CREATE TABLE IF NOT EXISTS feedback (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  org_id TEXT,
  user_email TEXT,
  user_name TEXT,
  category TEXT NOT NULL,
  message TEXT NOT NULL,
  page_path TEXT,
  status TEXT NOT NULL DEFAULT 'new', -- 'new' | 'reviewing' | 'resolved'
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_feedback_status ON feedback(status, created_at);
CREATE INDEX IF NOT EXISTS idx_feedback_user ON feedback(user_id, created_at);

-- Admin panel (mirrors migration 0012).
CREATE TABLE IF NOT EXISTS app_admins (
  email TEXT PRIMARY KEY, -- lowercased
  user_id TEXT,
  note TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_app_admins_user ON app_admins(user_id);

INSERT INTO app_admins (email, note)
VALUES ('abdulsayed56@gmail.com', 'Owner')
ON CONFLICT(email) DO NOTHING;

CREATE TABLE IF NOT EXISTS tutor_directory (
  tutor_id TEXT PRIMARY KEY, -- Clerk organization id or user id
  clerk_type TEXT,           -- 'user' | 'org'
  name TEXT,
  email TEXT,
  created_at TEXT,
  last_seen_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_tutor_directory_seen ON tutor_directory(last_seen_at);
