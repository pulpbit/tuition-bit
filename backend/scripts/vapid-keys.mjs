// Generate a VAPID key pair for Web Push.
//
//   cd backend
//   node scripts/vapid-keys.mjs
//
// Then store the output as Worker secrets:
//
//   npx wrangler secret put VAPID_PUBLIC_KEY
//   npx wrangler secret put VAPID_PRIVATE_KEY
//
// VAPID_SUBJECT is already set in wrangler.json (mailto:...). Never commit the
// private key.
import { webcrypto as crypto } from 'node:crypto'

const pair = await crypto.subtle.generateKey(
  { name: 'ECDSA', namedCurve: 'P-256' },
  true,
  ['sign', 'verify'],
)

const raw = await crypto.subtle.exportKey('raw', pair.publicKey)
const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey)

console.log('VAPID_PUBLIC_KEY=' + Buffer.from(raw).toString('base64url'))
console.log('VAPID_PRIVATE_KEY=' + jwk.d)
console.log('\nPublic key length must be 65 bytes (uncompressed P-256 point).')
