export interface Target {
  passScore: number | null
  passPercent: number | null
}

/** Null when the test has no target. */
export function isPassed(target: Target, score: number, maxScore: number): boolean | null {
  if (target.passScore !== null) return score >= target.passScore
  if (target.passPercent !== null) return score * 100 >= target.passPercent * maxScore
  return null
}

export interface AttemptLimit {
  attemptLimit: number | null
  attemptWindowHours: number | null
}

/**
 * When the student may start again, or null when they may now. The window of an attempt runs from
 * its start.
 */
export function nextAttemptAt(limit: AttemptLimit, startedAt: Date[], now: Date): Date | null {
  const { attemptLimit, attemptWindowHours } = limit
  if (attemptLimit === null || attemptWindowHours === null) return null
  const newestFirst = startedAt.map((start) => start.getTime()).sort((a, b) => b - a)
  const blocking = newestFirst[attemptLimit - 1]
  if (blocking === undefined) return null
  const next = new Date(blocking + attemptWindowHours * 3_600_000)
  return next > now ? next : null
}
