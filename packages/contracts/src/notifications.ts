import { z } from 'zod'

export const notificationSettingsSchema = z.object({
  /** Whether the student lets the bot send important messages. */
  botAllowed: z.boolean(),
})

export type NotificationSettings = z.infer<typeof notificationSettingsSchema>
