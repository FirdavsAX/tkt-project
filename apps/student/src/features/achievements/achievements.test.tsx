// @vitest-environment jsdom
import { createTestApp } from '@exam-prep/app-core/testing'
import type { Achievements } from '@exam-prep/contracts/learning-achievements'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { routes } from './routes'
import { StreakLink } from './StreakLink'

const localeFiles = import.meta.glob('../../locales/*/*.json', { eager: true, import: 'default' })
const student = { id: '00000000-0000-4000-8000-000000000001', name: 'Aziza', roles: [] }

let data: Achievements | null
const requests = vi.fn()

/** `counted` has one letter for each day, the last one is today. */
const streak = (counted: string, rest: Partial<Achievements['streak']> = {}) => ({
  current: 0,
  best: 0,
  week: [...counted].map((mark, index) => ({
    day: `2026-12-${19 + index}`,
    isCounted: mark === 'x',
  })),
  cardsToday: 0,
  cardGoal: 10,
  ...rest,
})
const badges: Achievements['badges'] = [
  { code: 'first_lesson', value: 1, goal: 1, earnedAt: '2026-12-20T10:00:00.000Z' },
  { code: 'first_test', value: 0, goal: 1, earnedAt: null },
  { code: 'cards', value: 42, goal: 100, earnedAt: null },
]

beforeEach(() => {
  requests.mockReset()
  vi.stubGlobal('fetch', async () => {
    requests()
    return data
      ? Response.json(data)
      : Response.json({ error: { code: 'internal_error', message: '' } }, { status: 500 })
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function open(path: string) {
  const { element } = await createTestApp({
    shell: null,
    sections: [],
    features: [
      ...routes.map((route) => ({ ...route, handle: { bare: true } })),
      { path: '/', element: <StreakLink />, handle: { bare: true } },
    ],
    localeFiles,
    sessionSource: { load: async () => student },
    path,
  })
  return render(element)
}

test('shows the streak, what today still needs and the badges', async () => {
  data = { streak: streak('--xx-x-', { current: 1, best: 4, cardsToday: 3 }), badges }
  await open('/profile/achievements')
  expect(await screen.findByRole('heading', { name: '1 day in a row' })).toBeDefined()
  expect(screen.getByText('Longest: 4 days')).toBeDefined()
  expect(screen.getByRole('img', { name: /last week: 3 of 7/ })).toBeDefined()
  expect(screen.getByText(/repeat 10 cards/)).toBeDefined()
  expect(screen.getByText('Cards today: 3 / 10')).toBeDefined()
  const rows = screen.getAllByRole('listitem').map(({ textContent }) => textContent)
  expect(rows).toEqual([
    'First finished lessonEarned: Dec 20, 2026',
    'First submitted test',
    '100 repeated cards42 / 100',
  ])
})

test('says when today is counted', async () => {
  data = { streak: streak('-----xx', { current: 2, best: 2, cardsToday: 10 }), badges }
  await open('/profile/achievements')
  expect(await screen.findByText('Today is counted.')).toBeDefined()
  expect(screen.queryByText(/Longest|Cards today/)).toBeNull()
})

test('offers to load again after a failure', async () => {
  data = null
  await open('/profile/achievements')
  expect(await screen.findByRole('button', { name: /again/i }, { timeout: 5000 })).toBeDefined()
})

test('the home screen shows the streak only when there is one', async () => {
  data = { streak: streak('----xx-', { current: 2, best: 2 }), badges }
  const first = await open('/')
  const link = await screen.findByRole('link', { name: /2 days in a row/ })
  expect(link.getAttribute('href')).toBe('/profile/achievements')
  first.unmount()

  data = { streak: streak('-------'), badges }
  requests.mockReset()
  await open('/')
  await waitFor(() => expect(requests).toHaveBeenCalled())
  expect(screen.queryByRole('link')).toBeNull()
})
