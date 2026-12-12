-- Migration 0012: admin panel.
--
-- Admin access is checked server-side against this table plus the optional
-- ADMIN_USER_IDS / ADMIN_EMAILS environment allowlists. The owner row is
-- seeded here so the panel works as soon as the migration is applied.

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

-- Lightweight directory of workspaces that have authenticated at least once.
-- Clerk remains the source of truth for names/emails; this table provides
-- last-seen data and a fallback when the Clerk API is unavailable.
CREATE TABLE IF NOT EXISTS tutor_directory (
  tutor_id TEXT PRIMARY KEY, -- Clerk organization id or user id
  clerk_type TEXT,           -- 'user' | 'org'
  name TEXT,
  email TEXT,
  created_at TEXT,
  last_seen_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_tutor_directory_seen ON tutor_directory(last_seen_at);
