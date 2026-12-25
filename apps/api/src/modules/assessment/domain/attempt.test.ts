import { expect, test } from 'vitest'
import { isPassed, nextAttemptAt } from './attempt'

test('a target is a number of points, a percentage or nothing', () => {
  const points = { passScore: 45, passPercent: null }
  expect([44, 45].map((score) => isPassed(points, score, 80))).toEqual([false, true])
  const percent = { passScore: null, passPercent: 70 }
  expect([6, 7].map((score) => isPassed(percent, score, 10))).toEqual([false, true])
  // 70% of 3 is 2.1, so two points are not enough.
  expect(isPassed(percent, 2, 3)).toBe(false)
  expect(isPassed({ passScore: null, passPercent: null }, 0, 3)).toBeNull()
})

test('the limit counts attempts by their start', () => {
  const now = new Date('2030-01-10T12:00:00Z')
  const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000)
  const limit = { attemptLimit: 2, attemptWindowHours: 24 }
  expect(nextAttemptAt(limit, [ago(1)], now)).toBeNull()
  expect(nextAttemptAt(limit, [ago(20), ago(1), ago(30)], now)).toEqual(ago(-4))
  expect(nextAttemptAt(limit, [ago(24), ago(1)], now)).toBeNull()
  const none = { attemptLimit: null, attemptWindowHours: null }
  expect(nextAttemptAt(none, [ago(1), ago(1)], now)).toBeNull()
})
