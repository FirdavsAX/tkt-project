import type { Share } from '@exam-prep/contracts/analytics'

const dayMs = 24 * 60 * 60 * 1000

export interface Period {
  from: Date
  to: Date
}

/** The last `days` days, and the same number of days before them. */
export function periodsOf(days: number, now: Date): { current: Period; previous: Period } {
  const from = new Date(now.getTime() - days * dayMs)
  return {
    current: { from, to: now },
    previous: { from: new Date(from.getTime() - days * dayMs), to: from },
  }
}

/** Rounded down like every score, so 199 of 200 is not 100%. */
export const shareOf = (count: number, total: number): Share => ({
  count,
  total,
  percent: total === 0 ? null : Math.floor((count * 100) / total),
})

/** What makes a student active. Signing in alone does not. */
export const learningEvents = [
  'lesson_opened',
  'lesson_completed',
  'attempt_started',
  'attempt_submitted',
] as const
