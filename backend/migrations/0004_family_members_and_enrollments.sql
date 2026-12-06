-- Migration 0004: family members (children) and billable enrollment periods.
-- Additive only. Existing students/payments/reminders are never modified here.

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
