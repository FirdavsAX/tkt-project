import { createHmac, randomInt, randomUUID } from 'node:crypto'
import { adminTelegramId, ports, secrets } from '../stack/settings'

const apiUrl = `http://localhost:${ports.api}`

export interface TelegramAccount {
  id: number
  name: string
}

/** Every test makes its own people, so tests do not disturb each other. */
export const newPerson = (name: string): TelegramAccount => ({
  id: randomInt(1_000_000, 2_000_000_000),
  name,
})

export const adminPerson: TelegramAccount = { id: adminTelegramId, name: 'Admin' }

/** Launch data signed with the bot's token, as Telegram gives it to a Mini App. */
export function initDataOf({ id, name }: TelegramAccount) {
  const params = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000)),
    user: JSON.stringify({ id, first_name: name, allows_write_to_pm: true }),
  })
  const signed = [...params]
    .map(([key, value]) => `${key}=${value}`)
    .sort()
    .join('\n')
  const key = createHmac('sha256', 'WebAppData').update(secrets.TELEGRAM_BOT_TOKEN).digest()
  params.set('hash', createHmac('sha256', key).update(signed).digest('hex'))
  return params.toString()
}

export interface Answer {
  status: number
  text: string
  // biome-ignore lint/suspicious/noExplicitAny: each test reads the few fields it needs.
  json: any
}

interface CallOptions {
  method?: string
  body?: unknown
  headers?: Record<string, string>
}

/** Calls the running API like an outside program would, past every screen. */
export async function call(
  path: string,
  { method, body, headers }: CallOptions = {},
  token?: string,
): Promise<Answer> {
  const isFile = body instanceof Blob
  const response = await fetch(new URL(path, apiUrl), {
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    headers: {
      ...(body !== undefined && !isFile && { 'content-type': 'application/json' }),
      ...(token && { authorization: `Bearer ${token}` }),
      ...headers,
    },
    ...(body !== undefined && { body: isFile ? body : JSON.stringify(body) }),
  })
  const text = await response.text()
  const isJson = response.headers.get('content-type')?.includes('json')
  return { status: response.status, text, json: isJson ? JSON.parse(text) : null }
}

export interface Client {
  userId: string
  /** The answer, whatever its status. */
  try(path: string, options?: CallOptions): Promise<Answer>
  /** The body of a successful answer. Anything else fails the test. */
  // biome-ignore lint/suspicious/noExplicitAny: see Answer.
  ok(path: string, options?: CallOptions): Promise<any>
}

export async function signIn(person: TelegramAccount): Promise<Client> {
  const signedIn = await call('/v1/identity/sign-in/mini-app', {
    body: { initData: initDataOf(person), device: { clientId: randomUUID() }, language: 'en' },
  })
  if (signedIn.json?.status !== 'signed_in') throw new Error(`Sign-in failed: ${signedIn.text}`)
  const { accessToken, user } = signedIn.json
  const request = (path: string, options: CallOptions = {}) =>
    call(
      path,
      { ...options, headers: { 'idempotency-key': randomUUID(), ...options.headers } },
      accessToken,
    )
  return {
    userId: user.id,
    try: request,
    async ok(path, options) {
      const answer = await request(path, options)
      if (answer.status >= 300) {
        throw new Error(`${options?.method ?? ''} ${path}: ${answer.status} ${answer.text}`)
      }
      return answer.json
    },
  }
}

export async function newMethodist(admin: Client): Promise<TelegramAccount> {
  const person = newPerson('Methodist')
  const { userId } = await signIn(person)
  await admin.ok(`/v1/identity/users/${userId}/roles/grant`, {
    body: { role: 'methodist', reason: 'Browser test' },
  })
  return person
}
