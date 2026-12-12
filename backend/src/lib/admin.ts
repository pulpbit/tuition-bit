import { getAuth } from '@hono/clerk-auth'
import { getClerkUser } from './clerk'

type AdminEnv = {
  DB: any
  ADMIN_USER_IDS?: string
  ADMIN_EMAILS?: string
  CLERK_SECRET_KEY?: string
}

export function splitEnv(value: unknown): string[] {
  return String(value || '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
}

/** Email from the Clerk session token, when the token carries one. */
export function claimEmail(auth: any): string {
  const claims: any = auth?.sessionClaims || {}
  return String(claims.email || claims.primary_email || claims.email_address || '')
    .trim()
    .toLowerCase()
}

/**
 * The signed-in user's email, falling back to the Clerk Backend API when the
 * session token does not include an email claim.
 */
export async function adminEmail(c: any): Promise<string> {
  const auth = getAuth(c)
  if (!auth?.userId) return ''
  const fromClaim = claimEmail(auth)
  if (fromClaim) return fromClaim
  const user = await getClerkUser(c.env, auth.userId)
  return String(user?.email || '').trim().toLowerCase()
}

/**
 * Admin access is granted by the app_admins table or the ADMIN_USER_IDS /
 * ADMIN_EMAILS environment allowlists. There is deliberately no
 * "allow everyone when unconfigured" bootstrap: the migration always seeds the
 * owner, so an empty configuration means nobody is an admin.
 */
export async function isAdmin(c: any): Promise<boolean> {
  const auth = getAuth(c)
  if (!auth?.userId) return false

  const userId = String(auth.userId).toLowerCase()
  if (splitEnv(c.env.ADMIN_USER_IDS).includes(userId)) return true

  let dbAdmins: Array<{ email: string | null; user_id: string | null }> = []
  try {
    const result = await c.env.DB.prepare('SELECT email, user_id FROM app_admins').all()
    dbAdmins = (result.results || []) as Array<{ email: string | null; user_id: string | null }>
  } catch (error) {
    // The admin tables may not exist yet on an un-migrated database. The env
    // allowlists still work, so log and continue rather than failing closed
    // silently.
    console.error('Admin table lookup failed', error)
  }

  if (dbAdmins.some((row) => row.user_id && String(row.user_id).toLowerCase() === userId)) {
    return true
  }

  const envEmails = splitEnv(c.env.ADMIN_EMAILS)
  const matches = (email: string) =>
    envEmails.includes(email)
    || dbAdmins.some((row) => String(row.email || '').trim().toLowerCase() === email)

  const emails = new Set<string>()
  const claim = claimEmail(auth)
  if (claim) emails.add(claim)
  for (const email of emails) {
    if (matches(email)) return true
  }

  if (emails.size === 0) {
    const email = await adminEmail(c)
    if (email && matches(email)) return true
  }

  return false
}
