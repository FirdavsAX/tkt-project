import { createHash, createSign, generateKeyPairSync } from 'node:crypto'
import { createServer, type IncomingMessage } from 'node:http'
import { ports, secrets } from './settings'

export interface TelegramAnswer {
  id: number
  name: string
  challenge: string
}

export interface BotMessage {
  chat_id: string
  text: string
}

export const encodeCode = (answer: TelegramAnswer) =>
  Buffer.from(JSON.stringify(answer)).toString('base64url')

/**
 * The only thing the tests replace. It signs real ID tokens, checks the code verifier like Telegram
 * does and keeps the bot's messages, so our own side of the sign-in runs unchanged.
 */
export function startTelegram() {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const messages: BotMessage[] = []

  function idToken({ id, name }: TelegramAnswer) {
    const seconds = Math.floor(Date.now() / 1000)
    const encode = (part: object) => Buffer.from(JSON.stringify(part)).toString('base64url')
    const claims = {
      iss: 'https://oauth.telegram.org',
      aud: secrets.TELEGRAM_CLIENT_ID,
      iat: seconds,
      exp: seconds + 300,
      id,
      name,
    }
    const signed = `${encode({ alg: 'RS256', typ: 'JWT', kid: 'e2e' })}.${encode(claims)}`
    return `${signed}.${createSign('RSA-SHA256').update(signed).sign(privateKey, 'base64url')}`
  }

  createServer(async (request, response) => {
    const answer = (status: number, body: unknown) =>
      response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
    const path = request.url ?? ''

    if (path === '/.well-known/jwks.json') {
      const key = { ...publicKey.export({ format: 'jwk' }), kid: 'e2e', alg: 'RS256', use: 'sig' }
      return answer(200, { keys: [key] })
    }
    if (path === '/token') {
      const body = new URLSearchParams(await readBody(request))
      const user: TelegramAnswer = JSON.parse(
        Buffer.from(body.get('code') ?? '', 'base64url').toString(),
      )
      const verifier = body.get('code_verifier') ?? ''
      const challenge = createHash('sha256').update(verifier).digest('base64url')
      if (challenge !== user.challenge) return answer(400, { error: 'invalid_grant' })
      return answer(200, { id_token: idToken(user) })
    }
    if (path.endsWith('/sendMessage')) {
      messages.push(JSON.parse(await readBody(request)))
      return answer(200, { ok: true })
    }
    if (path === '/messages') return answer(200, messages)
    answer(404, {})
  }).listen(ports.telegram, 'localhost')
}

async function readBody(request: IncomingMessage) {
  const chunks: Buffer[] = []
  for await (const chunk of request) chunks.push(chunk)
  return Buffer.concat(chunks).toString()
}
