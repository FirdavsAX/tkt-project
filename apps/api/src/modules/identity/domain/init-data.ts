import { hmac, hmacMatches } from './hmac'

export interface TelegramUser {
  id: bigint
  name: string
  /** The user has let the bot write to them. Unknown after web sign-in. */
  botAllowed?: boolean
}

const maxAgeSeconds = 60 * 60
/** Telegram's clock and ours may differ a little. */
const clockSkewSeconds = 60

/**
 * Reads the launch data of a Mini App. Returns null unless Telegram signed it for this bot within
 * the last hour. See https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 */
export async function readInitData(
  initData: string,
  botToken: string,
  now: Date,
): Promise<TelegramUser | null> {
  const params = new URLSearchParams(initData)
  const hash = params.get('hash')
  if (!hash) return null
  const signed = [...params]
    .filter(([key]) => key !== 'hash')
    .map(([key, value]) => `${key}=${value}`)
    .sort()
    .join('\n')
  if (!(await hmacMatches(await hmac('WebAppData', botToken), signed, hash))) return null

  const age = now.getTime() / 1000 - Number(params.get('auth_date') ?? Number.NaN)
  if (!(age <= maxAgeSeconds && age >= -clockSkewSeconds)) return null
  return readUser(params.get('user'))
}

function readUser(json: string | null): TelegramUser | null {
  if (!json) return null
  const user = JSON.parse(json) as Record<string, unknown>
  if (!Number.isSafeInteger(user.id)) return null
  const name = [user.first_name, user.last_name].filter((part) => typeof part === 'string')
  return {
    id: BigInt(user.id as number),
    name: name.join(' ').trim(),
    botAllowed: user.allows_write_to_pm === true,
  }
}
