import type { CardRating } from '@exam-prep/contracts/learning-flashcards'

export interface CardScheduleState {
  /** SM-2 ease factor in thousandths. */
  easeMilli: number
  intervalDays: number
  repetitions: number
  dueAt: Date
  lastReviewedAt: Date
}

const dayMs = 24 * 60 * 60 * 1000
const firstIntervals = [1, 6]
const maxIntervalDays = 365
const startEaseMilli = 2500
const minEaseMilli = 1300

/** The SM-2 ease formula for answer qualities 2, 3, 4 and 5. */
const easeChange: Record<CardRating, number> = { again: -320, hard: -140, good: 0, easy: 100 }

/**
 * Simplified SM-2. `current` is null on the first review.
 * - `again` starts the card over and leaves it due now, behind the cards that already wait.
 * - Any other rating gives 1 day, then 6, then the last interval times the ease.
 * - A card repeated before its time keeps its schedule, so extra practice cannot push it away.
 */
export function reviewCard(
  current: CardScheduleState | null,
  rating: CardRating,
  now: Date,
): CardScheduleState {
  const { easeMilli, intervalDays, repetitions } = current ?? {
    easeMilli: startEaseMilli,
    intervalDays: 0,
    repetitions: 0,
  }
  const changedEase = Math.max(minEaseMilli, easeMilli + easeChange[rating])

  if (rating === 'again') {
    return {
      // Forgetting a card counts once, not on every try to learn it again.
      easeMilli: repetitions > 0 ? changedEase : easeMilli,
      intervalDays: 0,
      repetitions: 0,
      dueAt: now,
      lastReviewedAt: now,
    }
  }
  if (current && current.dueAt > now) return { ...current, lastReviewedAt: now }

  const nextInterval = Math.min(
    maxIntervalDays,
    firstIntervals[repetitions] ?? Math.round((intervalDays * changedEase) / 1000),
  )
  return {
    easeMilli: changedEase,
    intervalDays: nextInterval,
    repetitions: repetitions + 1,
    dueAt: new Date(now.getTime() + nextInterval * dayMs),
    lastReviewedAt: now,
  }
}
