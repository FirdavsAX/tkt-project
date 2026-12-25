// @vitest-environment jsdom
import type { Role } from '@exam-prep/app-core'
import { createTestApp } from '@exam-prep/app-core/testing'
import type {
  AnalyticsOverview,
  AnalyticsSales,
  QuestionResults,
} from '@exam-prep/contracts/analytics'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { routes } from './routes'

const localeFiles = import.meta.glob('../../locales/*/*.json', { eager: true, import: 'default' })
const moduleId = '00000000-0000-4000-8000-000000000001'
const questionId = '00000000-0000-4000-8000-000000000002'

const overview: AnalyticsOverview = {
  activation: { count: 2, total: 3, percent: 66 },
  lessonCompletion: { count: 1, total: 4, percent: 25 },
  tests: {
    practice: { finished: 1, averagePercent: 75, passed: { count: 0, total: 0, percent: null } },
    mock: { finished: 5, averagePercent: 80, passed: { count: 3, total: 5, percent: 60 } },
  },
  retention: { count: 0, total: 0, percent: null },
  modules: [
    {
      moduleId,
      title: 'Module 1',
      activeStudents: 7,
      lessonsCompleted: 1,
      testsFinished: 6,
      averagePercent: null,
    },
  ],
}
const sales: AnalyticsSales = {
  conversion: { count: 1, total: 3, percent: 33 },
  grants: [
    { source: 'manual_payment', count: 11 },
    { source: 'promo_code', count: 0 },
    { source: 'admin', count: 2 },
  ],
}
const row = {
  questionId,
  moduleTitle: 'Module 1',
  asked: 9,
  correctPercent: 44,
  skippedPercent: 11,
}

let read: string[]
let results: QuestionResults
let status: number

beforeEach(() => {
  read = []
  status = 200
  results = { total: 1, questions: [{ ...row, prompt: 'Which word is a noun?' }] }
  vi.stubGlobal('fetch', async (path: string) => {
    read.push(path)
    if (path.includes('/overview')) return Response.json(overview, { status })
    if (path.includes('/sales')) return Response.json(sales)
    if (path.includes('/questions')) return Response.json(results)
    return Response.json({
      courses: [
        {
          id: moduleId,
          slug: 'course',
          title: 'Course',
          description: null,
          modules: [
            { id: moduleId, slug: 'one', title: 'Module 1', description: null, hasAccess: true },
          ],
        },
      ],
    })
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function open(role: Role, path = '/analytics') {
  const { element } = await createTestApp({
    shell: null,
    sections: [],
    features: routes.map((route) => ({ ...route, handle: { bare: true } })),
    localeFiles,
    roles: [role],
    path,
  })
  render(element)
}
const ring = (name: string) => screen.getByRole('progressbar', { name })

test('a methodist sees every number with its definition, and nothing about sales', async () => {
  await open('methodist')
  expect(await screen.findByText('2 / 3')).toBeDefined()
  expect(ring('Activation').textContent).toBe('66%')
  expect(ring('Mock exam score').textContent).toBe('80%')
  expect(screen.getByText('3 of 5 reached the target')).toBeDefined()
  // Nothing to count is not 0%.
  expect(ring('Retention').textContent).toBe('–')
  for (const item of within(screen.getByRole('list', { name: 'Overview' })).getAllByRole(
    'listitem',
  )) {
    expect(item.querySelector('.ui-list-note')?.textContent).toMatch(/period/)
  }
  expect(screen.getByRole('row', { name: 'Module 1 7 1 6 –' })).toBeDefined()
  expect(screen.queryByText('Sales')).toBeNull()
  expect(read.some((path) => path.includes('/sales'))).toBe(false)
})

test('an admin also sees sales, and the period changes every number', async () => {
  await open('admin')
  expect(await screen.findByText('1 / 3')).toBeDefined()
  expect(screen.getByText('11')).toBeDefined()
  fireEvent.change(screen.getByRole('combobox', { name: 'Period' }), { target: { value: '90' } })
  await waitFor(() => {
    expect(read).toContain('/v1/operations/analytics/overview?days=90')
    expect(read).toContain('/v1/operations/analytics/sales?days=90')
  })
  expect(screen.getByRole('link', { name: 'Question results' }).getAttribute('href')).toBe(
    '/analytics/questions?days=90',
  )
})

test('question results are sorted and filtered by the server', async () => {
  await open('methodist', '/analytics/questions?days=7')
  const link = await screen.findByRole('link', { name: 'Which word is a noun?' })
  expect(link.getAttribute('href')).toBe(`/questions/${questionId}`)
  expect(read).toContain(
    '/v1/operations/analytics/questions?days=7&sort=correct&direction=asc&offset=0',
  )
  fireEvent.click(screen.getByRole('button', { name: 'Skipped' }))
  await waitFor(() => expect(read.at(-1)).toContain('sort=skipped&direction=asc'))
  results = { total: 0, questions: [] }
  await screen.findByRole('option', { name: 'Module 1' })
  fireEvent.change(screen.getByRole('combobox', { name: 'Module' }), {
    target: { value: moduleId },
  })
  expect(await screen.findByText('No results yet')).toBeDefined()
  expect(read.at(-1)).toContain(`days=7&sort=skipped&direction=asc&moduleId=${moduleId}`)
})

test('an admin reads the questions without a link, and loads more', async () => {
  results = { ...results, total: 2 }
  await open('admin', '/analytics/questions')
  expect(await screen.findByText('Which word is a noun?')).toBeDefined()
  expect(screen.queryByRole('link', { name: 'Which word is a noun?' })).toBeNull()
  results = {
    total: 2,
    questions: [{ ...row, questionId: moduleId, prompt: 'Which word is a verb?' }],
  }
  fireEvent.click(screen.getByRole('button', { name: 'Show more' }))
  expect(await screen.findByText('Which word is a verb?')).toBeDefined()
  expect(read.at(-1)).toContain('offset=1')
  expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull()
})

test('a failed request offers another try', async () => {
  status = 500
  await open('methodist')
  const retry = await screen.findByRole('button', { name: 'Try again' })
  status = 200
  fireEvent.click(retry)
  expect(await screen.findByText('2 / 3')).toBeDefined()
})
