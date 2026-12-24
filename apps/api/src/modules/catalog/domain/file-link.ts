/** Long enough to open the file, short enough that a shared link soon stops working. */
export const fileLinkSeconds = 15 * 60

const encoder = new TextEncoder()

function importKey(secret: string | undefined) {
  if (!secret || secret.length < 32) {
    throw new Error('FILE_LINK_SECRET must have at least 32 characters')
  }
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  )
}

const payload = (resourceId: string, expires: number) => encoder.encode(`${resourceId}.${expires}`)

function fromHex(hex: string) {
  if (!/^[0-9a-f]{64}$/.test(hex)) return null
  return Uint8Array.from(hex.match(/../g) ?? [], (byte) => Number.parseInt(byte, 16))
}

export async function signFileLink(secret: string, resourceId: string, now: Date) {
  const expires = Math.floor(now.getTime() / 1000) + fileLinkSeconds
  const signed = await crypto.subtle.sign(
    'HMAC',
    await importKey(secret),
    payload(resourceId, expires),
  )
  const signature = Array.from(new Uint8Array(signed), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
  return { expires, signature }
}

export async function isFileLinkValid(
  secret: string,
  link: { resourceId: string; expires: number; signature: string },
  now: Date,
) {
  const signature = fromHex(link.signature)
  if (!signature || link.expires * 1000 <= now.getTime()) return false
  return crypto.subtle.verify(
    'HMAC',
    await importKey(secret),
    signature,
    payload(link.resourceId, link.expires),
  )
}
