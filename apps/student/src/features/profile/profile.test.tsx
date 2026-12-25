// @vitest-environment jsdom
import type { IdentitySession, User } from '@exam-prep/app-core'
import { createTestApp } from '@exam-prep/app-core/testing'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ProfilePage } from './ProfilePage'

const localeFiles = import.meta.glob('../../locales/*/*.json', { eager: true, import: 'default' })
const id = (last: number) => `00000000-0000-4000-8000-00000000000${last}`
const date = '2026-12-20T10:00:00.000Z'
const student: User = { id: id(1), name: 'Aziza', roles: ['student'] }

const signOut = vi.fn<() => Promise<void>>()
const sent = vi.fn<(request: string, body?: unknown) => void>()
let answers: Record<string, () => Response>
let user: User | null

// jsdom has no modal dialogs.
HTMLDialogElement.prototype.showModal = function () {
  this.open = true
}
HTMLDialogElement.prototype.close = function () {
  this.open = false
}

const failure = (status: number, code: string) =>
  Response.json({ error: { code, message: code } }, { status })
const session = (last: number, rest = {}) => ({
  id: id(last),
  status: 'active',
  isCurrent: false,
  deviceLabel: 'Chrome, Windows',
  lastUsedAt: date,
  createdAt: date,
  ...rest,
})

beforeEach(async () => {
  user = student
  sent.mockReset()
  signOut.mockReset()
  signOut.mockImplementation(async () => {
    user = null
  })
  let settings = { botAllowed: false, remindersEnabled: false }
  answers = {
    'GET /v1/operations/notification-settings': () => Response.json(settings),
    'PUT /v1/operations/notification-settings': () => {
      settings = { ...settings, ...(sent.mock.lastCall?.[1] as object) }
      return Response.json(settings)
    },
    'GET /v1/identity/devices': () =>
      Response.json({
        devices: [{ id: id(5), label: 'Telegram, Android', lastSeenAt: date, createdAt: date }],
        limits: { devices: 2, replacementsLeft: 0, nextReplacementAt: date },
      }),
    'GET /v1/identity/sessions': () =>
      Response.json({ sessions: [session(6, { isCurrent: true }), session(7)] }),
  }
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const request = `${init.method} ${path}`
    if (init.method !== 'GET') sent(request, init.body ? JSON.parse(String(init.body)) : undefined)
    return answers[request]?.() ?? failure(500, 'internal_error')
  })
})
afterEach(() => {
  cleanup()
  delete window.Telegram
  vi.unstubAllGlobals()
})

async function open() {
  const { element } = await createTestApp({
    shell: null,
    sections: [],
    features: [
      {
        path: '/profile',
        element: <ProfilePage session={{ signOut } as unknown as IdentitySession} />,
        handle: { bare: true },
      },
    ],
    localeFiles,
    sessionSource: { load: async () => user },
    path: '/profile',
  })
  render(element)
  await screen.findByRole('heading', { name: 'Profile' })
}
const section = (name: string) => within(screen.getByRole('region', { name }))
const click = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }))

test('has language, devices with their limit, and sessions', async () => {
  await open()
  expect(screen.getByRole('combobox', { name: 'Language' })).toBeDefined()
  expect(await section('Devices').findByText('Telegram, Android')).toBeDefined()
  expect(section('Devices').getByText(/limit: 2.*left: 0.*Dec 20, 2026/)).toBeDefined()
  expect(await section('Open sessions').findByText('You are here now')).toBeDefined()
  // Only the other session can be closed here.
  expect(section('Open sessions').getAllByRole('button')).toHaveLength(1)
})

test('closes another session, also when it is already gone', async () => {
  answers[`DELETE /v1/identity/sessions/${id(7)}`] = () => {
    answers['GET /v1/identity/sessions'] = () =>
      Response.json({ sessions: [session(6, { isCurrent: true })] })
    return failure(404, 'not_found')
  }
  await open()
  await click('Close session: Chrome, Windows')
  expect(await screen.findByText('The session was closed')).toBeDefined()
  await waitFor(() => expect(section('Open sessions').queryByRole('button')).toBeNull())
})

test('turning reminders on also asks for the bot when it may not write yet', async () => {
  await open()
  const reminders = await screen.findByRole('checkbox', { name: /reminder/ })
  expect(reminders).toHaveProperty('checked', false)
  fireEvent.click(reminders)
  await waitFor(() => expect(reminders).toHaveProperty('checked', true))
  const path = 'PUT /v1/operations/notification-settings'
  expect(sent).toHaveBeenLastCalledWith(path, { remindersEnabled: true, botAllowed: true })
  await waitFor(() => expect(reminders.getAttribute('aria-disabled')).toBeNull())
  fireEvent.click(reminders)
  await waitFor(() => expect(reminders).toHaveProperty('checked', false))
  expect(sent).toHaveBeenLastCalledWith(path, { remindersEnabled: false })
})

test('turns bot messages on and keeps the old value after a failure', async () => {
  await open()
  const box = await screen.findByRole('checkbox', { name: /Telegram bot/ })
  fireEvent.click(box)
  await waitFor(() => expect(box).toHaveProperty('checked', true))
  expect(sent).toHaveBeenCalledWith('PUT /v1/operations/notification-settings', {
    botAllowed: true,
  })
  answers['PUT /v1/operations/notification-settings'] = () => failure(500, 'internal_error')
  fireEvent.click(box)
  expect(await screen.findByText('The change was not saved. Try again.')).toBeDefined()
  expect(box).toHaveProperty('checked', true)
})

test('signs out', async () => {
  await open()
  await click('Sign out')
  expect(await screen.findByText('You are signed out')).toBeDefined()
  expect(sent).not.toHaveBeenCalled()
})

test('deletes the account only after a confirmation, then forgets the session', async () => {
  answers['DELETE /v1/identity/me'] = () => new Response(null, { status: 204 })
  await open()
  await click('Delete account')
  await click('Delete permanently')
  expect(screen.getByText('Tick this box to delete the account.')).toBeDefined()
  expect(sent).not.toHaveBeenCalled()

  fireEvent.click(screen.getByRole('checkbox', { name: /I understand/ }))
  await click('Delete permanently')
  expect(await screen.findByText('You are signed out')).toBeDefined()
  expect(sent).toHaveBeenCalledWith('DELETE /v1/identity/me', undefined)
  expect(signOut).toHaveBeenCalledOnce()
})

test('a failed deletion keeps the student signed in', async () => {
  await open()
  await click('Delete account')
  fireEvent.click(screen.getByRole('checkbox', { name: /I understand/ }))
  await click('Delete permanently')
  expect(await screen.findByText('The account was not deleted. Try again.')).toBeDefined()
  expect(signOut).not.toHaveBeenCalled()
})
