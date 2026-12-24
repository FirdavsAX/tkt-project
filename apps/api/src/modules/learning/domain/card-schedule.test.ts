import type { CardRating } from '@exam-prep/contracts/learning-flashcards'
import { expect, test } from 'vitest'
import { type CardScheduleState, reviewCard } from './card-schedule'

const start = new Date('2026-01-01T10:00:00Z')

/** Reviews the card with each rating exactly when it is due. */
function reviewAll(ratings: CardRating[]) {
  const states: CardScheduleState[] = []
  for (const rating of ratings) {
    const last = states.at(-1) ?? null
    states.push(reviewCard(last, rating, last?.dueAt ?? start))
  }
  return states
}
const intervals = (ratings: CardRating[]) => reviewAll(ratings).map((state) => state.intervalDays)
const eases = (ratings: CardRating[]) => reviewAll(ratings).map((state) => state.easeMilli)

test.each<[CardRating, number[], number[]]>([
  ['again', [0, 0, 0, 0], [2500, 2500, 2500, 2500]],
  ['hard', [1, 6, 12, 23], [2360, 2220, 2080, 1940]],
  ['good', [1, 6, 15, 38], [2500, 2500, 2500, 2500]],
  ['easy', [1, 6, 17, 49], [2600, 2700, 2800, 2900]],
])('%s every time', (rating, days, ease) => {
  const ratings = [rating, rating, rating, rating]
  expect(intervals(ratings)).toEqual(days)
  expect(eases(ratings)).toEqual(ease)
})

test('the card is due after its interval', () => {
  expect(reviewCard(null, 'good', start)).toEqual({
    easeMilli: 2500,
    intervalDays: 1,
    repetitions: 1,
    dueAt: new Date('2026-01-02T10:00:00Z'),
    lastReviewedAt: start,
  })
})

test('a forgotten card is due now, starts over and grows more slowly', () => {
  const states = reviewAll(['good', 'good', 'good', 'again', 'again', 'good', 'good', 'good'])
  expect(states[3]).toMatchObject({ intervalDays: 0, repetitions: 0, easeMilli: 2180 })
  expect(states[3]?.dueAt).toEqual(states[3]?.lastReviewedAt)
  expect(states[4]?.easeMilli).toBe(2180)
  expect(states.slice(5).map((state) => state.intervalDays)).toEqual([1, 6, 13])
})

test('the ease and the interval stay within their limits', () => {
  expect(eases(Array(12).fill('hard')).at(-1)).toBe(1300)
  expect(intervals(Array(12).fill('easy')).at(-1)).toBe(365)
})

test('a review before its time changes the schedule only when the card is forgotten', () => {
  const [, second] = reviewAll(['good', 'good'])
  if (!second) throw new Error('No schedule')
  const early = new Date(second.dueAt.getTime() - 1)
  for (const rating of ['hard', 'good', 'easy'] as const) {
    expect(reviewCard(second, rating, early)).toEqual({ ...second, lastReviewedAt: early })
  }
  expect(reviewCard(second, 'again', early)).toMatchObject({ intervalDays: 0, dueAt: early })
})
