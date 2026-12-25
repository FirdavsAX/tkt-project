// @vitest-environment jsdom
import { ApiError } from '@exam-prep/app-core'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createAnswerSync, readUnsent } from './answer-sync'
import { formatClock, secondsLeft } from './clock'

const options = [{ key: 'A' }, { key: 'B' }]
const questions = ['one', 'two'].map((id) => ({ id, options, selectedOptionKey: null }))

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  localStorage.clear()
})

test('an answer changed while the last one is on its way is sent after it', async () => {
  const replies: (() => void)[] = []
  const save = vi.fn(
    (_answers: { optionKey: string }[]) => new Promise<void>((resolve) => replies.push(resolve)),
  )
  const sync = createAnswerSync({ attemptId: 'x', questions, save })
  sync.choose('one', 'A')
  sync.choose('one', 'B')
  sync.choose('two', 'A')
  const done = sync.flush()
  expect(save).toHaveBeenCalledTimes(1)
  replies[0]?.()
  await vi.advanceTimersByTimeAsync(0)
  expect(save.mock.calls[1]?.[0]).toEqual([
    { attemptQuestionId: 'one', optionKey: 'B' },
    { attemptQuestionId: 'two', optionKey: 'A' },
  ])
  replies[1]?.()
  expect(await done).toBe(true)
  expect(sync.getState()).toMatchObject({ unsent: 0, chosen: { one: 'B', two: 'A' } })
})

test('retries on its own until it stops', async () => {
  const save = vi.fn().mockRejectedValue(new ApiError('network', null, ''))
  const sync = createAnswerSync({ attemptId: 'x', questions, save })
  const stop = sync.start()
  sync.choose('one', 'A')
  await vi.advanceTimersByTimeAsync(0)
  expect(sync.getState()).toMatchObject({ failing: true, unsent: 1 })
  await vi.advanceTimersByTimeAsync(2000)
  expect(save).toHaveBeenCalledTimes(2)
  stop()
  await vi.advanceTimersByTimeAsync(60_000)
  expect(save).toHaveBeenCalledTimes(2)
})

test('stops when the server closed the attempt and keeps what it refused', async () => {
  const save = vi.fn().mockRejectedValue(new ApiError('attempt_closed', 409, ''))
  const sync = createAnswerSync({ attemptId: 'x', questions, save })
  sync.start()
  sync.choose('one', 'A')
  await vi.advanceTimersByTimeAsync(60_000)
  expect(save).toHaveBeenCalledTimes(1)
  expect(sync.getState().closed).toBe(true)
  expect(readUnsent('x', questions)).toEqual({ one: 'A' })
})

test('ignores stored answers that do not fit the attempt', () => {
  localStorage.setItem('unsent-answers:x', JSON.stringify({ one: 'Z', three: 'A', two: 'B' }))
  expect(readUnsent('x', questions)).toEqual({ two: 'B' })
  localStorage.setItem('unsent-answers:x', 'broken')
  expect(readUnsent('x', questions)).toEqual({})
})

test('time is counted from the server clock', () => {
  const clock = {
    serverTime: '2026-01-01T10:00:00.000Z',
    deadlineAt: '2026-01-01T11:20:00.000Z',
    receivedAt: 5000,
  }
  expect(secondsLeft(clock, 5000)).toBe(4800)
  expect(secondsLeft(clock, 5000 + 4801 * 1000)).toBe(0)
  expect(secondsLeft({ ...clock, deadlineAt: null }, 5000)).toBeNull()
  expect(formatClock(4800)).toBe('1:20:00')
  expect(formatClock(59)).toBe('00:59')
})
