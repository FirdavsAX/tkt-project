import { sign, verify } from 'hono/jwt'
import { z } from 'zod'
import type { Env } from '../../env'
import { hmac, hmacMatches, sha256, toHex } from './domain/hmac'

export const accessTokenSeconds = 10 * 60
/** Counted from the last refresh. */
export const refreshTokenSeconds = 30 * 24 * 60 * 60
/** For the steps between opening Telegram and being signed in. */
export const signInStepSeconds = 10 * 60

const payloads = {
  access: z.object({
    sub: z.uuid(),
    sid: z.uuid(),
    roles: z.array(z.enum(['student', 'methodist', 'admin'])),
  }),
  /** A finished Telegram sign-in that still has to choose a device to replace. */
  ticket: z.object({
    sub: z.uuid(),
    clientId: z.uuid(),
    label: z.string().optional(),
    web: z.boolean(),
  }),
  /** Ties the answer from Telegram to the browser that asked for it. */
  web_sign_in: z.object({ state: z.string(), verifier: z.string(), redirectUri: z.string() }),
}

type Payloads = { [Kind in keyof typeof payloads]: z.infer<(typeof payloads)[Kind]> }

/** Without this check a missing secret would sign tokens with an empty key. */
export function secret(
  env: Env,
  name: 'SESSION_SECRET' | 'TELEGRAM_BOT_TOKEN' | 'TELEGRAM_CLIENT_SECRET',
) {
  const value = env[name]
  if (!value || (name === 'SESSION_SECRET' && value.length < 32)) {
    throw new Error(`${name} is missing or too short`)
  }
  return value
}

/** The kind is part of the token, so one kind never passes for another. */
export async function signToken<Kind extends keyof Payloads>(
  env: Env,
  kind: Kind,
  payload: Payloads[Kind],
  expiresAt: Date,
) {
  const exp = Math.floor(expiresAt.getTime() / 1000)
  return sign({ ...payload, aud: kind, exp }, secret(env, 'SESSION_SECRET'), 'HS256')
}

/** Returns null for a token that is forged, expired or of another kind. */
export async function readToken<Kind extends keyof Payloads>(
  env: Env,
  kind: Kind,
  token: string,
): Promise<Payloads[Kind] | null> {
  const key = secret(env, 'SESSION_SECRET')
  const payload = await verify(token, key, { alg: 'HS256', aud: kind }).catch(() => null)
  return (payloads[kind].safeParse(payload).data as Payloads[Kind] | undefined) ?? null
}

export function randomText() {
  return toHex(crypto.getRandomValues(new Uint8Array(32)).buffer)
}

export const hashRefreshToken = async (token: string) => toHex(await sha256(token))

/** Signed, so only a token we issued can count as reuse and end the session it names. */
export async function createRefreshToken(env: Env, sessionId: string) {
  const content = `${sessionId}.${randomText()}`
  return `${content}.${toHex(await hmac(secret(env, 'SESSION_SECRET'), content))}`
}

/** Returns the session a refresh token belongs to, or null when we did not issue it. */
export async function refreshTokenSession(env: Env, token: string) {
  const end = token.lastIndexOf('.')
  const content = token.slice(0, Math.max(0, end))
  const valid = await hmacMatches(secret(env, 'SESSION_SECRET'), content, token.slice(end + 1))
  return valid ? z.uuid().parse(content.split('.')[0]) : null
}
