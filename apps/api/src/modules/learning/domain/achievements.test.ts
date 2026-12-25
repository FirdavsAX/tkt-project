import { badgeCodes } from '@exam-prep/contracts/learning-achievements'
import { expect, test } from 'vitest'
import { badgeProgress, lastWeek, streakOf, studyDayOf } from './achievements'

const today = '2027-01-02'
const streak = (...days: string[]) => streakOf(new Set(days), today)

test('a day starts at midnight in Tashkent', () => {
  expect(studyDayOf(new Date('2026-12-31T18:59:59Z'))).toBe('2026-12-31')
  expect(studyDayOf(new Date('2026-12-31T19:00:00Z'))).toBe('2027-01-01')
})

test('counts days in a row, also over the end of a year', () => {
  expect(streak()).toEqual({ current: 0, best: 0 })
  expect(streak('2026-12-31', '2027-01-01', today)).toEqual({ current: 3, best: 3 })
})

test('today breaks the streak only once it is over', () => {
  expect(streak('2026-12-31', '2027-01-01')).toEqual({ current: 2, best: 2 })
  expect(streak('2026-12-30', '2026-12-31')).toEqual({ current: 0, best: 2 })
})

test('the best streak stays after a gap', () => {
  const days = ['2026-12-01', '2026-12-02', '2026-12-03', '2027-01-01', today]
  expect(streak(...days)).toEqual({ current: 2, best: 3 })
})

test('the week ends today', () => {
  const week = lastWeek(new Set(['2026-12-26', '2026-12-27', today]), today)
  expect(week.map(({ day }) => day)).toHaveLength(7)
  expect(week.filter(({ isCounted }) => isCounted).map(({ day }) => day)).toEqual([
    '2026-12-27',
    today,
  ])
  expect(week.at(-1)).toEqual({ day: today, isCounted: true })
})

test('badges stop at their goal and follow the order of the contract', () => {
  const badges = badgeProgress({
    completedLessons: 5,
    submittedTests: 0,
    masteredLessons: 0,
    completedModules: 0,
    reviewedCards: 42,
    bestStreak: 8,
  })
  expect(badges.map(({ code }) => code)).toEqual(badgeCodes)
  expect(badges.map(({ value, goal }) => `${value}/${goal}`)).toEqual([
    '1/1',
    '0/1',
    '0/1',
    '0/1',
    '42/100',
    '7/7',
    '8/30',
  ])
})
