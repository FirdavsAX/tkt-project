import { z } from 'zod'

export const notificationSettingsSchema = z.object({
  /** Whether the student lets the bot send important messages. */
  botAllowed: z.boolean(),
  /** At most one study reminder a day. Off until the student turns it on. */
  remindersEnabled: z.boolean(),
})

export type NotificationSettings = z.infer<typeof notificationSettingsSchema>

/** What is left out keeps its value. Turning the bot off turns reminders off too. */
export const changeNotificationSettingsSchema = notificationSettingsSchema.partial()

export type ChangeNotificationSettings = z.infer<typeof changeNotificationSettingsSchema>
