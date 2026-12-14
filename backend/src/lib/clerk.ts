import { createClerkClient } from '@clerk/backend'

type ClerkEnv = {
  CLERK_SECRET_KEY?: string
}

type ClerkClient = ReturnType<typeof createClerkClient>

export interface ClerkUserSummary {
  id: string
  name: string
  email: string | null
  imageUrl: string | null
  createdAt: string | null
  lastSignInAt: string | null
}

export interface ClerkOrganizationSummary {
  id: string
  name: string
  imageUrl: string | null
  createdAt: string | null
  membersCount: number
}

export interface ClerkMemberSummary {
  id: string
  name: string
  email: string | null
  role: string
  imageUrl: string | null
}

// The client is cheap to reuse and Workers reuse module scope per isolate.
let cached: { key: string; client: ClerkClient } | null = null

// Email lookups happen on admin checks when the session token has no email
// claim. A short per-isolate cache keeps that from becoming an API call on
// every navigation.
const userCache = new Map<string, { at: number; value: ClerkUserSummary | null }>()
const USER_CACHE_TTL_MS = 60_000

function clientFor(env: ClerkEnv): ClerkClient | null {
  const key = String(env.CLERK_SECRET_KEY || '').trim()
  if (!key) return null
  if (!cached || cached.key !== key) {
    cached = { key, client: createClerkClient({ secretKey: key }) }
  }
  return cached.client
}

function toISOString(value: number | null | undefined): string | null {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

function displayName(firstName?: string | null, lastName?: string | null): string {
  return [firstName, lastName]
    .map((part) => String(part || '').trim())
    .filter(Boolean)
    .join(' ')
}

function toUser(user: any): ClerkUserSummary {
  const primary = (user.emailAddresses || []).find(
    (item: any) => item.id === user.primaryEmailAddressId,
  )
  const email = String(primary?.emailAddress || user.emailAddresses?.[0]?.emailAddress || '')
    .trim()
    .toLowerCase()
  return {
    id: String(user.id),
    name: displayName(user.firstName, user.lastName) || user.username || email || 'Unnamed tutor',
    email: email || null,
    imageUrl: user.imageUrl || null,
    createdAt: toISOString(user.createdAt),
    lastSignInAt: toISOString(user.lastSignInAt),
  }
}

function toOrganization(organization: any): ClerkOrganizationSummary {
  return {
    id: String(organization.id),
    name: String(organization.name || 'Untitled workspace'),
    imageUrl: organization.imageUrl || null,
    createdAt: toISOString(organization.createdAt),
    membersCount: Number(organization.membersCount || 0),
  }
}

export async function getClerkUser(env: ClerkEnv, userId: string): Promise<ClerkUserSummary | null> {
  const client = clientFor(env)
  if (!client || !userId) return null

  const cacheKey = `${String(env.CLERK_SECRET_KEY || '')}:${userId}`
  const hit = userCache.get(cacheKey)
  if (hit && Date.now() - hit.at < USER_CACHE_TTL_MS) return hit.value

  let value: ClerkUserSummary | null = null
  try {
    value = toUser(await client.users.getUser(userId))
  } catch (error) {
    console.error('Clerk user lookup failed', error)
  }

  userCache.set(cacheKey, { at: Date.now(), value })
  if (userCache.size > 200) {
    for (const [key, entry] of userCache) {
      if (Date.now() - entry.at >= USER_CACHE_TTL_MS) userCache.delete(key)
    }
  }
  return value
}

/** Permanently delete a Clerk user (used by account deletion). */
export async function deleteClerkUser(env: ClerkEnv, userId: string): Promise<boolean> {
  const client = clientFor(env)
  if (!client || !userId) return false
  try {
    await client.users.deleteUser(userId)
    userCache.delete(`${String(env.CLERK_SECRET_KEY || '')}:${userId}`)
    return true
  } catch (error) {
    console.error('Clerk user deletion failed', error)
    return false
  }
}

export async function listClerkUsers(
  env: ClerkEnv,
  options: { limit?: number; offset?: number; query?: string } = {},
): Promise<{ users: ClerkUserSummary[]; totalCount: number }> {
  const client = clientFor(env)
  if (!client) return { users: [], totalCount: 0 }
  try {
    const params: Record<string, unknown> = {
      limit: Math.min(Math.max(Number(options.limit ?? 100), 1), 100),
      offset: Math.max(Number(options.offset ?? 0), 0),
    }
    if (options.query) params.query = options.query
    const response = await client.users.getUserList(params as any)
    return {
      users: (response.data || []).map(toUser),
      totalCount: Number(response.totalCount || 0),
    }
  } catch (error) {
    console.error('Clerk user list failed', error)
    return { users: [], totalCount: 0 }
  }
}

export async function listAllClerkUsers(
  env: ClerkEnv,
  max = 500,
): Promise<ClerkUserSummary[]> {
  const users: ClerkUserSummary[] = []
  const limit = 100
  for (let offset = 0; offset < max; offset += limit) {
    const page = await listClerkUsers(env, { limit, offset })
    users.push(...page.users)
    if (page.users.length < limit || users.length >= page.totalCount) break
  }
  return users
}

export async function listClerkOrganizations(
  env: ClerkEnv,
  options: { limit?: number; offset?: number; query?: string } = {},
): Promise<{ organizations: ClerkOrganizationSummary[]; totalCount: number }> {
  const client = clientFor(env)
  if (!client) return { organizations: [], totalCount: 0 }
  try {
    const params: Record<string, unknown> = {
      limit: Math.min(Math.max(Number(options.limit ?? 100), 1), 100),
      offset: Math.max(Number(options.offset ?? 0), 0),
      includeMembersCount: true,
    }
    if (options.query) params.query = options.query
    const response = await client.organizations.getOrganizationList(params as any)
    return {
      organizations: (response.data || []).map(toOrganization),
      totalCount: Number(response.totalCount || 0),
    }
  } catch (error) {
    console.error('Clerk organization list failed', error)
    return { organizations: [], totalCount: 0 }
  }
}

export async function listAllClerkOrganizations(
  env: ClerkEnv,
  max = 500,
): Promise<ClerkOrganizationSummary[]> {
  const organizations: ClerkOrganizationSummary[] = []
  const limit = 100
  for (let offset = 0; offset < max; offset += limit) {
    const page = await listClerkOrganizations(env, { limit, offset })
    organizations.push(...page.organizations)
    if (page.organizations.length < limit || organizations.length >= page.totalCount) break
  }
  return organizations
}

export async function getClerkOrganizationMembers(
  env: ClerkEnv,
  organizationId: string,
): Promise<ClerkMemberSummary[]> {
  const client = clientFor(env)
  if (!client || !organizationId) return []
  try {
    const response = await client.organizations.getOrganizationMembershipList({
      organizationId,
      limit: 100,
      offset: 0,
    })
    return (response.data || []).map((membership: any) => {
      const publicData = membership.publicUserData || {}
      const email = String(publicData.identifier || '').trim().toLowerCase()
      return {
        id: String(publicData.userId || membership.id),
        name: displayName(publicData.firstName, publicData.lastName) || email || 'Member',
        email: email || null,
        role: String(membership.role || 'member'),
        imageUrl: publicData.imageUrl || null,
      }
    })
  } catch (error) {
    console.error('Clerk membership list failed', error)
    return []
  }
}
