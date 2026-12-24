// @vitest-environment jsdom
import { createTestApp } from '@exam-prep/app-core/testing'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { finishOnboarding } from '../features/onboarding/finished'
import { routes } from '../routes'
import { Shell } from './Shell'
import { sections } from './sections'

const localeFiles = import.meta.glob('../locales/*/*.json', { eager: true, import: 'default' })

beforeEach(() => {
  localStorage.clear()
  finishOnboarding('test')
  vi.stubGlobal('scrollTo', () => {})
})
afterEach(cleanup)

test('has four sections and moves focus to the opened one', async () => {
  const { element } = await createTestApp({
    shell: <Shell />,
    sections,
    features: routes,
    localeFiles,
  })
  render(element)
  const menu = await screen.findByRole('navigation', { name: 'Main menu' })
  const links = within(menu).getAllByRole('link')
  expect(links.map((link) => link.textContent)).toEqual(['Home', 'Learn', 'Practice', 'Profile'])

  fireEvent.click(within(menu).getByRole('link', { name: 'Profile' }))
  expect(await screen.findByRole('heading', { name: 'Profile' })).toBeDefined()
  expect(document.activeElement).toBe(screen.getByRole('main'))
  expect(document.title).toMatch(/^Profile · /)

  fireEvent.change(screen.getByRole('combobox', { name: 'Language' }), {
    target: { value: 'uz-Latn' },
  })
  expect(await screen.findByRole('link', { name: 'Oʻrganish' })).toBeDefined()
  fireEvent.change(screen.getByRole('combobox', { name: 'Koʻrinish' }), {
    target: { value: 'dark' },
  })
  expect(document.documentElement.dataset.theme).toBe('dark')
})
