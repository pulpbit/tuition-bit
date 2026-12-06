-- Migration number: 0003 	 2026-09-13T07:57:18.435Z

ALTER TABLE payments ADD COLUMN payment_mode TEXT NOT NULL DEFAULT 'Cash';
