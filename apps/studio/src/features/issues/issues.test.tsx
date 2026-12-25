// @vitest-environment jsdom
import type { Role } from '@exam-prep/app-core'
import { createTestApp } from '@exam-prep/app-core/testing'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { routes } from './routes'

const localeFiles = import.meta.glob('../../locales/*/*.json', { eager: true, import: 'default' })
const id = (last: number) => `00000000-0000-4000-8000-00000000000${last}`
const date = '2026-12-20T10:00:00.000Z'
const issue = {
  id: id(1),
  target: {
    type: 'question',
    versionId: id(2),
    contentId: id(3),
    versionNumber: 4,
    title: 'Which word is a noun?',
  },
  message: 'Two answers are right',
  status: 'new',
  reporterId: id(5),
  handledBy: null,
  createdAt: date,
  updatedAt: date,
}
let status: string
let read: string[]
const patch = vi.fn<(path: string, body: unknown) => Response>()

beforeEach(() => {
  status = 'new'
  read = []
  patch.mockReset()
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    if (init.method === 'PATCH') return patch(path, JSON.parse(String(init.body)))
    read.push(path)
    const items = path.includes('status=rejected') ? [] : [{ ...issue, status }]
    return Response.json({ items, nextCursor: null })
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function open(roles: Role[]) {
  const { element } = await createTestApp({
    shell: null,
    sections: [],
    features: routes.map((route) => ({ ...route, handle: { bare: true } })),
    localeFiles,
    roles,
    path: '/issues',
  })
  render(element)
  await screen.findByText('Two answers are right')
}
const buttons = () => screen.getAllByRole('button').map((button) => button.textContent)

test('a methodist sees a report and changes its status', async () => {
  patch.mockImplementation(() => {
    status = 'resolved'
    return Response.json({ ...issue, status })
  })
  await open(['methodist'])
  expect(screen.getByText('Question, version 4: Which word is a noun?')).toBeDefined()
  expect(screen.queryByRole('link')).toBeNull()
  expect(buttons()).toEqual(['Start work', 'Mark as resolved', 'Reject'])
  fireEvent.click(screen.getByRole('button', { name: 'Mark as resolved' }))
  expect(await screen.findByRole('button', { name: 'Reopen' })).toBeDefined()
  expect(patch).toHaveBeenCalledWith(`/v1/operations/issues/${issue.id}`, { status: 'resolved' })
})

test('shows the new status when a colleague was faster', async () => {
  patch.mockImplementation(() => {
    status = 'rejected'
    return Response.json({ error: { code: 'issue_status_conflict', message: '' } }, { status: 409 })
  })
  await open(['admin'])
  expect(screen.getByRole('link', { name: 'Who reported it' })).toBeDefined()
  fireEvent.click(screen.getByRole('button', { name: 'Start work' }))
  expect(await screen.findByText(/Someone else has already changed/)).toBeDefined()
  expect(await screen.findByRole('button', { name: 'Reopen' })).toBeDefined()
})

test('filters by status', async () => {
  await open(['methodist'])
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'rejected' } })
  expect(await screen.findByText('No reports')).toBeDefined()
  await waitFor(() => expect(read.at(-1)).toBe('/v1/operations/issues?status=rejected'))
})
