// @vitest-environment jsdom
import type { Role } from '@exam-prep/app-core'
import { createTestApp } from '@exam-prep/app-core/testing'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { routes } from '../routes'
import { Shell } from './Shell'
import { sections } from './sections'

const localeFiles = import.meta.glob('../locales/*/*.json', { eager: true, import: 'default' })

beforeEach(() => vi.stubGlobal('scrollTo', () => {}))
afterEach(cleanup)

async function open(roles: Role[], path = '/') {
  const { element } = await createTestApp({
    shell: <Shell />,
    sections,
    features: [...routes, { path: '/admin/:id', element: <h1>Secret</h1> }],
    localeFiles,
    roles,
    path,
  })
  render(element)
  await screen.findByRole('main')
}

const menu = () =>
  within(screen.getByRole('navigation'))
    .getAllByRole('link')
    .map((link) => link.textContent)

const content = ['Courses', 'Questions', 'Lessons', 'Flashcards', 'Tests and mocks']
const shared = ['Home', 'Reported issues', 'Analytics']
const admin = ['Sales', 'Users']

test.each<[Role[], string[]]>([
  [['methodist'], [...shared, ...content]],
  [['admin'], [...shared, ...admin]],
  [
    ['methodist', 'admin'],
    [...shared, ...content, ...admin],
  ],
])('shows %j their own menu', async (roles, expected) => {
  await open(roles)
  expect(menu()).toEqual(expected)
})

test('a methodist cannot open an admin page by its address', async () => {
  await open(['methodist'], '/admin/7')
  expect(screen.getByText("You don't have access to this section")).toBeDefined()
  expect(screen.queryByText('Secret')).toBeNull()
  cleanup()
  await open(['admin'], '/admin/7')
  expect(screen.getByText('Secret')).toBeDefined()
})

test.each(['/', '/somewhere'])('a student sees no menu and no screen at %s', async (path) => {
  await open(['student'], path)
  expect(screen.getByText("You don't have access to this section")).toBeDefined()
  expect(screen.queryByRole('navigation')).toBeNull()
})
