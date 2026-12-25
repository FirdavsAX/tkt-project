import { expect, test } from 'vitest'
import { periodsOf, shareOf } from './analytics'

test('a period is followed back by one of the same length', () => {
  const date = (day: string) => new Date(`2026-12-${day}T10:00:00Z`)
  expect(periodsOf(7, date('25'))).toEqual({
    current: { from: date('18'), to: date('25') },
    previous: { from: date('11'), to: date('18') },
  })
})

test('a share is rounded down and empty without a total', () => {
  expect(shareOf(2, 3).percent).toBe(66)
  expect(shareOf(199, 200).percent).toBe(99)
  expect(shareOf(5, 5).percent).toBe(100)
  expect(shareOf(0, 0)).toEqual({ count: 0, total: 0, percent: null })
})
