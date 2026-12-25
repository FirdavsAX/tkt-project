import type {
  ChangeNotificationSettings,
  NotificationSettings,
} from '@exam-prep/contracts/notifications'
import { and, eq, isNull } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import type { MessageSender } from '../../../core/services'
import { schema } from '../../../db'
import { fillText } from '../domain/message-text'
import en from './locales/en.json'
import uzCyrl from './locales/uz-Cyrl.json'
import uzLatn from './locales/uz-Latn.json'
import { sendTelegramMessage } from './telegram'

const { notificationSettings, telegramIdentities, users } = schema

type Texts = Record<keyof typeof uzLatn, string>
type Locale = (typeof schema.locale.enumValues)[number]
const texts: Record<Locale, Texts> = { 'uz-Latn': uzLatn, en, 'uz-Cyrl': uzCyrl }

const isTemplate = (name: string): name is keyof Texts => Object.hasOwn(uzLatn, name)

export async function readSettings(db: Database, userId: string): Promise<NotificationSettings> {
  const [settings] = await db
    .select({
      botAllowed: notificationSettings.botAllowed,
      remindersEnabled: notificationSettings.remindersEnabled,
    })
    .from(notificationSettings)
    .where(eq(notificationSettings.userId, userId))
  return settings ?? { botAllowed: false, remindersEnabled: false }
}

/**
 * Without the bot there are no reminders, so they are turned off with it. They do not come back
 * until the student asks for them again.
 */
export async function saveSettings(
  db: Database,
  userId: string,
  { botAllowed, remindersEnabled }: ChangeNotificationSettings,
) {
  const changes = {
    botAllowed,
    remindersEnabled: botAllowed === false ? false : remindersEnabled,
  }
  await db
    .insert(notificationSettings)
    .values({ userId, ...changes })
    .onConflictDoUpdate({
      target: notificationSettings.userId,
      set: { ...changes, updatedAt: new Date() },
    })
}

/** Writes to the student in Telegram, in the language of their account. */
export const botMessages: MessageSender = {
  async send({ env, db }, { userId, template, params }) {
    if (!isTemplate(template)) throw new Error(`Unknown message "${template}"`)

    const [recipient] = await db
      .select({ chatId: telegramIdentities.telegramUserId, locale: users.locale })
      .from(users)
      .innerJoin(telegramIdentities, eq(telegramIdentities.userId, users.id))
      .innerJoin(notificationSettings, eq(notificationSettings.userId, users.id))
      .where(
        and(
          eq(users.id, userId),
          isNull(users.deletedAt),
          eq(notificationSettings.botAllowed, true),
        ),
      )
    if (!recipient) return

    const text = fillText(texts[recipient.locale][template], params)
    if (!env.TELEGRAM_BOT_TOKEN) {
      console.warn(`Message "${template}" was not sent: TELEGRAM_BOT_TOKEN is not set`)
      return
    }
    const result = await sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, recipient.chatId, text)
    if (result === 'refused') await saveSettings(db, userId, { botAllowed: false })
  },
}
