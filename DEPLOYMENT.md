# Tuition Bit – Deployment Guide

## Prerequisites
- Cloudflare account
- Wrangler CLI: `npm install -g wrangler`
- Login: `wrangler login`

---

## Step 1: Create D1 Database

Run this once to create the production database:

```bash
cd backend
wrangler d1 create tuition-bit-db
```

Copy the **database_id** from the output and update `backend/wrangler.json`:

```json
{
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "tuition-bit-db",
      "database_id": "PASTE_YOUR_DATABASE_ID_HERE"
    }
  ]
}
```

---

## Step 2: Apply Schema to Production D1

**⚠️ WARNING:** Never run `schema.sql` against an existing database — it's for fresh setups only.
Use **D1 Migrations** instead (see Appendix A).

### Fresh database (first time only):
```bash
cd backend
wrangler d1 execute tuition-bit-db --remote --file=schema.sql
```

### Existing database (safe — uses `CREATE TABLE IF NOT EXISTS`):
```bash
cd backend
wrangler d1 migrations apply tuition-bit-db --remote
```

---

## Step 3: Add Clerk Secrets to Worker

```bash
wrangler secret put CLERK_PUBLISHABLE_KEY
# Enter: pk_test_dXAtYmVldGxlLTE4LmNsZXJrLmFjY291bnRzLmRldiQ

wrangler secret put CLERK_SECRET_KEY
# Enter: sk_test_vs0pxdqWGsGH6tISMD0D65Nq8P7L23ylfSGZmVGU4b
```

---

## Step 3b: Create the Admin Account

The admin panel (`/admin`) is gated server-side by the `app_admins` table plus optional
environment allowlists. Migration `0012_admin_panel.sql` creates both `app_admins` and
`tutor_directory`, and seeds `abdulsayed56@gmail.com` as the owner.

1. Apply migrations (see Appendix A):
   ```bash
   cd backend
   npx wrangler d1 migrations apply tuition-bit-db --remote
   ```
2. Sign in to the app with `abdulsayed56@gmail.com`. The **Admin** links appear in the
   sidebar, the mobile menu and the header shield.
3. Add another admin at any time (no redeploy needed):
   ```bash
   npx wrangler d1 execute tuition-bit-db --remote \
     --command="INSERT INTO app_admins (email, note) VALUES ('person@example.com', 'Admin') ON CONFLICT(email) DO NOTHING"
   ```
   Remove one with `DELETE FROM app_admins WHERE email = '...'`.
4. Optional quick override without touching the DB:
   ```bash
   wrangler secret put ADMIN_EMAILS   # comma-separated emails
   wrangler secret put ADMIN_USER_IDS # comma-separated Clerk user ids
   ```
   Env allowlists are additive; the DB table always applies.

The teacher list is enriched with the Clerk Backend API using the existing
`CLERK_SECRET_KEY` (never exposed to the frontend). If Clerk is unreachable, the panel falls
back to the rows recorded in `tutor_directory`. Admin checks also fall back to the Clerk API
when the session token has no `email` claim; enabling the `email` claim in the Clerk
dashboard is optional and only saves that lookup.

For local development, create `backend/.dev.vars` (git-ignored):

```
CLERK_PUBLISHABLE_KEY=...
CLERK_SECRET_KEY=...
ADMIN_EMAILS=abdulsayed56@gmail.com
```

---

---

## Step 3c: Enable Mobile Notifications (Web Push)

Push is optional. Without the secrets below, the app still works and the in-app
badge on **Reminders** keeps counting new reminders — nothing breaks, nothing is
retried in a loop.

1. Generate a key pair (run once, never share the private key):
   ```bash
   cd backend
   node scripts/vapid-keys.mjs
   ```
2. Store both values as Worker secrets:
   ```bash
   npx wrangler secret put VAPID_PUBLIC_KEY    # paste the 65-byte public key
   npx wrangler secret put VAPID_PRIVATE_KEY   # paste the private key
   ```
   `VAPID_SUBJECT` is already set in `backend/wrangler.json`. Change it if the
   contact email changes.
3. Redeploy (`npx wrangler deploy`) so the Worker picks up the secrets, then in
   the app: **Settings → Mobile notifications → Turn on**.
4. Local development: add the same two keys to `backend/.dev.vars`.

Notes:

- One notification is sent per tutor per daily run, not one per student. It reads
  like “3 reminders ready — ₹4,500 pending”.
- iPhone/iPad needs iOS 16.4+ and the app added to the Home Screen. In Safari
  without installing, push is not available; the in-app badge is used instead.
- Dead subscriptions (404/410) are deleted automatically on the next send.
- Reminder emails/WhatsApp messages still go out from the Reminders screen — push
  is only a nudge to open the app.

The daily reminder job runs from the cron trigger in `backend/wrangler.json`
(`30 3 * * *` UTC = 9:00 AM IST). To change the time, edit that line and redeploy.

---

## Step 4: Deploy Backend (Cloudflare Workers)
```bash
cd backend
wrangler deploy
```

After deploy, you'll get a URL like:
`https://tuition-bit-api.<your-subdomain>.workers.dev`

---

## Step 5: Update Frontend API URL

Update your frontend `.env.production` file:

```
VITE_CLERK_PUBLISHABLE_KEY=pk_test_dXAtYmVldGxlLTE4LmNsZXJrLmFjY291bnRzLmRldiQ
VITE_API_URL=https://tuition-bit-api.<your-subdomain>.workers.dev
```

Then update all `http://localhost:8787` references in frontend to use `import.meta.env.VITE_API_URL`.

---

## Step 6: Build Frontend

```bash
cd frontend
npm run build
```

---

## Step 7: Deploy Frontend (Cloudflare Pages)

Option A – Wrangler CLI:
```bash
cd frontend
wrangler pages deploy dist --project-name=tuition-bit
```

Option B – GitHub integration (recommended):
1. Push project to GitHub
2. In Cloudflare Dashboard → Pages → Create project → Connect GitHub repo
3. Set build settings:
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - **Root directory:** `frontend`
4. Add environment variable: `VITE_CLERK_PUBLISHABLE_KEY`

---

## Step 8: Add Deployed Pages URL to Clerk Dashboard

In Clerk Dashboard → Settings → Allowed Origins, add:
- `https://tuition-bit.pages.dev` (or your custom domain)

Also update `backend/src/index.ts` CORS to allow the production domain.

---

## Appendix A: D1 Migration Workflow

Use this for **all future schema changes** to avoid data loss.

### Create a new migration
```bash
cd backend
npx wrangler d1 migrations create tuition-bit-db description_of_change
```

Edit the generated file in `backend/migrations/` with your SQL.

### Apply migrations to production
```bash
cd backend
npx wrangler d1 migrations apply tuition-bit-db --remote
```

### Apply migrations to local dev
```bash
cd backend
npx wrangler d1 migrations apply tuition-bit-db --local
```

### Rules
- Never `DROP TABLE` — use `CREATE TABLE IF NOT EXISTS` for new tables
- Never `ALTER TABLE DROP COLUMN` — that would delete data
- For new columns: `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`
- Always test with `--local` first, then `--remote`
