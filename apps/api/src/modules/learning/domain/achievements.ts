import type { BadgeCode } from '@exam-prep/contracts/learning-achievements'

/** A streak day is a calendar day here, wherever the student is. */
export const studyTimeZone = 'Asia/Tashkent'

/** Different cards that make a day count without a lesson or a test. */
export const dailyCardGoal = 10

const weekDays = 7
const dayMs = 24 * 60 * 60 * 1000
// This locale writes dates as 2026-12-31.
const dayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: studyTimeZone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** The calendar day of the moment, such as `2026-12-31`. */
export const studyDayOf = (moment: Date) => dayFormat.format(moment)

const shiftDay = (day: string, days: number) =>
  new Date(Date.parse(day) + days * dayMs).toISOString().slice(0, 10)

/**
 * Today does not break the streak before it is over: until it counts, the streak is the one that
 * ended yesterday.
 */
export function streakOf(days: ReadonlySet<string>, today: string) {
  const lengthUpTo = (day: string) => {
    let length = 0
    while (days.has(shiftDay(day, -length))) length += 1
    return length
  }
  const ends = [...days].filter((day) => !days.has(shiftDay(day, 1)))
  return {
    current: lengthUpTo(days.has(today) ? today : shiftDay(today, -1)),
    best: Math.max(0, ...ends.map(lengthUpTo)),
  }
}

export const lastWeek = (days: ReadonlySet<string>, today: string) =>
  Array.from({ length: weekDays }, (_, index) => {
    const day = shiftDay(today, index + 1 - weekDays)
    return { day, isCounted: days.has(day) }
  })

export interface AchievementTotals {
  completedLessons: number
  submittedTests: number
  masteredLessons: number
  completedModules: number
  reviewedCards: number
  bestStreak: number
}

const badgeRules: { code: BadgeCode; total: keyof AchievementTotals; goal: number }[] = [
  { code: 'first_lesson', total: 'completedLessons', goal: 1 },
  { code: 'first_test', total: 'submittedTests', goal: 1 },
  { code: 'first_mastery', total: 'masteredLessons', goal: 1 },
  { code: 'module_completed', total: 'completedModules', goal: 1 },
  { code: 'cards', total: 'reviewedCards', goal: 100 },
  { code: 'streak_week', total: 'bestStreak', goal: 7 },
  { code: 'streak_month', total: 'bestStreak', goal: 30 },
]

export const badgeProgress = (totals: AchievementTotals) =>
  badgeRules.map(({ code, total, goal }) => ({ code, goal, value: Math.min(totals[total], goal) }))
