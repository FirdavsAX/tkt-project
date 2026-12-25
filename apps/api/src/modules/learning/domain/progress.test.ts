import { expect, test } from 'vitest'
import { type LessonState, masteryOf, nextSteps } from './progress'

const day = (number: number) => new Date(Date.UTC(2030, 0, number))
const lesson = (id: string, started?: number, completed?: number): LessonState => ({
  id,
  moduleId: 'module',
  title: id,
  startedAt: started ? day(started) : null,
  completedAt: completed ? day(completed) : null,
})
const retake = {
  type: 'retake_test' as const,
  assessmentId: 'test',
  lessonId: 'a',
  moduleId: 'module',
  title: 'Test',
  bestPercent: 40,
  masteryPercent: 60,
}
const order = (
  lessons: LessonState[],
  test: typeof retake | null,
  dueCount: number,
  open: string[] = [],
) =>
  nextSteps(lessons, test, dueCount, new Set(open)).map((step) =>
    'lessonId' in step ? [step.type, step.lessonId] : [step.type],
  )

test('mastery needs a test and the best attempt at the level of the lesson', () => {
  expect(masteryOf(60, false, null)).toBeNull()
  expect(masteryOf(60, true, null)).toMatchObject({ bestPercent: null, isMastered: false })
  expect(masteryOf(60, true, 59)).toMatchObject({ isMastered: false })
  expect(masteryOf(60, true, 60)).toMatchObject({ isMastered: true })
  // The test was archived, the result stays.
  expect(masteryOf(60, false, 80)).toMatchObject({ isMastered: true })
})

test('an unfinished lesson comes first, then a test, cards and a new lesson', () => {
  const lessons = [lesson('a', 1, 2), lesson('b', 3), lesson('c')]
  expect(order(lessons, retake, 4)).toEqual([
    ['continue_lesson', 'b'],
    ['retake_test', 'a'],
    ['review_cards'],
    ['start_lesson', 'c'],
  ])
  const finished = [lesson('a', 1, 2), lesson('b', 3, 4), lesson('c')]
  expect(order(finished, retake, 4)[0]).toEqual(['retake_test', 'a'])
  expect(order(finished, null, 4)[0]).toEqual(['review_cards'])
  expect(order(finished, null, 0)).toEqual([['start_lesson', 'c']])
})

test('a new lesson of an open module goes before the ones of closed modules', () => {
  const lessons = [lesson('a'), { ...lesson('b'), moduleId: 'bought' }]
  expect(order(lessons, null, 0)).toEqual([['start_lesson', 'a']])
  expect(order(lessons, null, 0, ['bought'])).toEqual([['start_lesson', 'b']])
  // Nothing new is left in the open module.
  expect(
    order([lesson('a'), { ...lesson('b', 1, 2), moduleId: 'bought' }], null, 0, ['bought']),
  ).toEqual([['start_lesson', 'a']])
})

test('the unfinished lesson opened last wins', () => {
  expect(order([lesson('a', 1), lesson('b', 5), lesson('c', 3)], null, 0)).toEqual([
    ['continue_lesson', 'b'],
  ])
})

test('the new lesson follows the last finished one, then the skipped ones', () => {
  const skipped = [lesson('a'), lesson('b', 1, 2), lesson('c')]
  expect(order(skipped, null, 0)).toEqual([['start_lesson', 'c']])
  expect(order([lesson('a'), lesson('b', 1, 2)], null, 0)).toEqual([['start_lesson', 'a']])
})

test('nothing is left when every lesson is finished', () => {
  expect(order([lesson('a', 1, 2)], null, 0)).toEqual([])
  expect(order([], null, 0)).toEqual([])
})
