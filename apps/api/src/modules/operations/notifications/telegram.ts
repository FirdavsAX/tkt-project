type SendResult = 'sent' | 'refused'

/**
 * Sends plain text through the bot. `refused` means the user blocked the bot or never let it write.
 * The address contains the token, so no error here repeats the address or its cause.
 */
export async function sendTelegramMessage(
  token: string,
  chatId: bigint,
  text: string,
): Promise<SendResult> {
  let response: Response
  try {
    response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId.toString(), text }),
      signal: AbortSignal.timeout(10_000),
    })
  } catch {
    throw new Error('Telegram could not be reached')
  }
  await response.body?.cancel()
  if (response.ok) return 'sent'
  if (response.status === 403) return 'refused'
  throw new Error(`Telegram answered with status ${response.status}`)
}
