import { z } from 'zod'

/** In the order the screen shows them. */
export const badgeCodes = [
  'first_lesson',
  'first_test',
  'first_mastery',
  'module_completed',
  'cards',
  'streak_week',
  'streak_month',
] as const
export const badgeCodeSchema = z.enum(badgeCodes)
export type BadgeCode = z.infer<typeof badgeCodeSchema>

export const achievementsSchema = z.object({
  streak: z.object({
    /** Counted days in a row up to today, or up to yesterday while today is not counted yet. */
    current: z.int(),
    best: z.int(),
    /** The last seven days in Tashkent, today last. */
    week: z.array(z.object({ day: z.iso.date(), isCounted: z.boolean() })),
    /** Different cards repeated today, and how many of them make the day count. */
    cardsToday: z.int(),
    cardGoal: z.int(),
  }),
  badges: z.array(
    z.object({
      code: badgeCodeSchema,
      /** Never above `goal`. */
      value: z.int(),
      goal: z.int(),
      /** Null until earned. An earned badge stays. */
      earnedAt: z.iso.datetime().nullable(),
    }),
  ),
})
export type Achievements = z.infer<typeof achievementsSchema>
