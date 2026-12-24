import { verifyWithJwks } from 'hono/jwt'
import { encodeBase64Url } from 'hono/utils/encode'
import { z } from 'zod'
import type { Env } from '../../../env'
import { sha256 } from '../domain/hmac'
import type { TelegramUser } from '../domain/init-data'
import { secret } from '../tokens'

/** Log In With Telegram, OpenID Connect. See https://core.telegram.org/bots/telegram-login */
const issuer = 'https://oauth.telegram.org'
const timeoutMs = 10_000

const claimsSchema = z.object({
  /** The bot's ID, which may arrive as a number. */
  aud: z.union([z.string(), z.number()]).transform(String),
  exp: z.number(),
  /** The Telegram user ID. `sub` is a different identifier. */
  id: z.union([z.string().regex(/^\d{1,18}$/), z.int().positive()]).transform(BigInt),
  name: z.string().default(''),
})

export async function authorizationUrl(
  env: Env,
  { state, verifier, redirectUri }: { state: string; verifier: string; redirectUri: string },
) {
  const url = new URL('/auth', issuer)
  url.search = new URLSearchParams({
    client_id: env.TELEGRAM_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: 'code',
    // Without bot access the bot cannot write to someone who has only used the web.
    scope: 'openid profile telegram:bot_access',
    state,
    code_challenge: encodeBase64Url(await sha256(verifier)).replace(/=+$/, ''),
    code_challenge_method: 'S256',
  }).toString()
  return url.toString()
}

/** Returns null when Telegram refuses the code or the ID token does not hold. */
export async function exchangeCode(
  env: Env,
  { code, verifier, redirectUri }: { code: string; verifier: string; redirectUri: string },
): Promise<TelegramUser | null> {
  const credentials = `${env.TELEGRAM_CLIENT_ID}:${secret(env, 'TELEGRAM_CLIENT_SECRET')}`
  const response = await fetch(`${issuer}/token`, {
    method: 'POST',
    headers: { authorization: `Basic ${btoa(credentials)}` },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      client_id: env.TELEGRAM_CLIENT_ID,
      code_verifier: verifier,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (response.status === 400) return null
  // Anything else is our settings or an outage, not a bad sign-in, so it must be seen in the logs.
  if (!response.ok) throw new Error(`Telegram token endpoint answered ${response.status}`)
  const { id_token: idToken } = z.object({ id_token: z.string() }).parse(await response.json())

  const keys = await fetch(`${issuer}/.well-known/jwks.json`, {
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!keys.ok) throw new Error(`Telegram key endpoint answered ${keys.status}`)
  const jwks = (await keys.json()) as { keys: JsonWebKey[] }
  const payload = await verifyWithJwks(idToken, {
    keys: jwks.keys as NonNullable<Parameters<typeof verifyWithJwks>[1]['keys']>,
    allowedAlgorithms: ['RS256', 'ES256'],
    // Our clock may be a little behind Telegram's, so a token "from the future" is fine.
    verification: { iss: issuer, iat: false },
  }).catch(() => null)

  const claims = claimsSchema.safeParse(payload)
  if (!claims.success || claims.data.aud !== env.TELEGRAM_CLIENT_ID) return null
  return { id: claims.data.id, name: claims.data.name.trim() }
}
