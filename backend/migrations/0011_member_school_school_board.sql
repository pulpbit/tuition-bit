-- Migration number: 0011 	 2026-12-07T17:58:22.220Z

CREATE TABLE IF NOT EXISTS student_member_academics (
  member_id TEXT PRIMARY KEY,
  school TEXT NOT NULL,
  board TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (member_id) REFERENCES student_members(id) ON DELETE CASCADE
);

INSERT OR IGNORE INTO student_member_academics (member_id, school, board)
SELECT
  members.id,
  COALESCE(NULLIF(trim(students.school), ''), 'Not specified'),
  NULLIF(trim(students.board), '')
FROM student_members AS members
JOIN students ON students.id = members.student_id;
