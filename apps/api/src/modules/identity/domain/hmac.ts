const encoder = new TextEncoder()

const importKey = (key: string | ArrayBuffer) =>
  crypto.subtle.importKey(
    'raw',
    typeof key === 'string' ? encoder.encode(key) : key,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  )

export const toHex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('')

export async function hmac(key: string | ArrayBuffer, message: string): Promise<ArrayBuffer> {
  return crypto.subtle.sign('HMAC', await importKey(key), encoder.encode(message))
}

/** Compares in constant time. */
export async function hmacMatches(key: string | ArrayBuffer, message: string, hex: string) {
  if (!/^[0-9a-f]{64}$/.test(hex)) return false
  const signature = Uint8Array.from(hex.match(/../g) ?? [], (byte) => Number.parseInt(byte, 16))
  return crypto.subtle.verify('HMAC', await importKey(key), signature, encoder.encode(message))
}

export async function sha256(message: string): Promise<ArrayBuffer> {
  return crypto.subtle.digest('SHA-256', encoder.encode(message))
}
