// @vitest-environment jsdom

import { createTestApp } from '@exam-prep/app-core/testing'
import type { ImportRow, ImportRows } from '@exam-prep/contracts/question-import'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { Shell } from '../../app/Shell'
import { sections } from '../../app/sections'
import { routes } from './routes'

const localeFiles = import.meta.glob('../../locales/*/*.json', { eager: true, import: 'default' })
const moduleId = '00000000-0000-4000-8000-000000000001'
const importId = '00000000-0000-4000-8000-000000000002'

type Sent = { path: string; key: string | null; body: unknown }
let sent: Sent[]
let failNextSave: boolean
let hasModules: boolean

const module = {
  id: moduleId,
  slug: 'one',
  title: 'Module one',
  description: null,
  hasAccess: true,
}
const check = ({ row, prompt, correct }: ImportRow) => ({
  row,
  problems: correct ? [] : ['correct_missing'],
  warnings: prompt === 'Known' ? ['duplicate'] : [],
  contentHash: prompt,
})

function answer(path: string, body: unknown): unknown {
  if (path === '/v1/catalog/courses') {
    const modules = hasModules ? [module] : []
    return { courses: [{ id: moduleId, slug: 'c', title: 'Course', description: null, modules }] }
  }
  if (path.endsWith('/topics')) return { topics: [{ id: moduleId, title: 'Grammar' }] }
  if (path.endsWith('/imports/check')) return { rows: (body as ImportRows).rows.map(check) }
  if (path.endsWith('/imports')) return { id: importId }
  return { savedRows: (body as ImportRows).rows.length, refused: [] }
}

beforeEach(() => {
  sent = []
  failNextSave = false
  hasModules = true
  vi.stubGlobal('scrollTo', () => {})
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const body = init.body ? JSON.parse(String(init.body)) : undefined
    sent.push({ path, key: new Headers(init.headers).get('idempotency-key'), body })
    if (failNextSave && path.endsWith('/rows')) {
      failNextSave = false
      return Response.json({ error: { code: 'internal_error', message: '' } }, { status: 500 })
    }
    return Response.json(answer(path, body))
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function open() {
  const { element } = await createTestApp({
    shell: <Shell />,
    sections,
    features: routes,
    localeFiles,
    roles: ['methodist'],
    path: '/questions/import',
  })
  render(element)
}

async function checkFile(text: string) {
  await open()
  fireEvent.change(await screen.findByLabelText(/^Module/), { target: { value: moduleId } })
  const file = new File([text], 'bank.csv')
  fireEvent.change(screen.getByLabelText(/^File/), { target: { files: [file] } })
  fireEvent.submit(screen.getByRole('button', { name: 'Check' }))
}

const file = 'question,option_a,option_b,correct\nNew,a,b,A\nKnown,a,b,A\nBroken,a,b,\nNew,a,b,B'
const saves = () => sent.filter(({ path }) => path.endsWith('/rows'))

test('shows what is wrong with each row and saves only the confirmed ones', async () => {
  await checkFile(file)
  await screen.findByText('Total: 4. Valid: 3, of which duplicates: 2. With errors: 1.')
  expect(screen.getByText('The correct answer is missing')).toBeDefined()
  expect(screen.getByText('Duplicate: the bank already has this question')).toBeDefined()
  expect(screen.getByText('Duplicate: the same question as in row 2')).toBeDefined()
  expect(screen.queryByRole('checkbox', { name: 'Row 4' })).toBeNull()

  fireEvent.click(screen.getByRole('checkbox', { name: 'Row 3' }))
  fireEvent.click(screen.getByRole('button', { name: 'Save as drafts (2)' }))
  await screen.findByText('Questions saved: 2')
  expect(sent.find(({ path }) => path.endsWith('/imports'))?.body).toEqual({
    fileName: 'bank.csv',
    totalRows: 4,
  })
  expect(
    saves()
      .flatMap(({ body }) => (body as ImportRows).rows)
      .map(({ row }) => row),
  ).toEqual([2, 3])

  fireEvent.click(screen.getByRole('button', { name: 'Import another file' }))
  expect(screen.getByLabelText<HTMLSelectElement>(/^Module/).value).toBe('')
})

test('a failed save continues with the same request', async () => {
  failNextSave = true
  await checkFile(file)
  fireEvent.click(await screen.findByRole('button', { name: 'Save as drafts (1)' }))
  await screen.findByText('Not all questions were saved')
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await screen.findByText('Questions saved: 1')
  const [first, second] = saves()
  expect(first?.key).toBeTruthy()
  expect(second).toEqual(first)
})

test('explains why a file cannot be checked', async () => {
  await checkFile('question,option_a\nWhat?,a')
  expect(
    await screen.findByText('The first row lacks these columns: option_b, correct.'),
  ).toBeDefined()
  expect(sent.some(({ path }) => path.includes('/imports'))).toBe(false)
})

test('says when there is no module to import into', async () => {
  hasModules = false
  await open()
  expect(await screen.findByText('There are no modules yet')).toBeDefined()
})
