import { expect, test, vi } from 'vitest'
import type { Env } from './env'
import { runDueJobs } from './scheduler'

const env = { DATABASE_URL: '' } as Env
const now = new Date('2026-01-01T03:00:00Z')

test('runs only the jobs that are due', async () => {
  const due = { name: 'due', isDue: () => true, run: vi.fn(async () => {}) }
  const later = { name: 'later', isDue: () => false, run: vi.fn(async () => {}) }
  await runDueJobs([due, later], env, now)
  expect(due.run).toHaveBeenCalledWith(env, now)
  expect(later.run).not.toHaveBeenCalled()
})

test('a failing job does not stop the others and is reported', async () => {
  const failing = {
    name: 'failing',
    isDue: () => true,
    run: async () => {
      throw new Error('boom')
    },
  }
  const healthy = { name: 'healthy', isDue: () => true, run: vi.fn(async () => {}) }
  await expect(runDueJobs([failing, healthy], env, now)).rejects.toThrow('Scheduled jobs failed')
  expect(healthy.run).toHaveBeenCalledOnce()
})
