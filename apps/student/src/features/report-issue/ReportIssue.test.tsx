// @vitest-environment jsdom
import { createTestApp } from '@exam-prep/app-core/testing'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ReportIssue } from './ReportIssue'

const localeFiles = import.meta.glob('../../locales/*/*.json', { eager: true, import: 'default' })
const target = { type: 'lesson', versionId: '00000000-0000-4000-8000-000000000001' } as const
const server = vi.fn<typeof fetch>()

// jsdom has no modal dialogs.
HTMLDialogElement.prototype.showModal = function () {
  this.open = true
}
HTMLDialogElement.prototype.close = function () {
  this.open = false
}

beforeEach(async () => {
  server.mockReset()
  vi.stubGlobal('fetch', server)
  const { element } = await createTestApp({
    shell: <ReportIssue target={target} />,
    sections: [],
    localeFiles,
  })
  render(element)
  fireEvent.click(await screen.findByRole('button', { name: 'Report an issue' }))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const write = (value: string) =>
  fireEvent.change(screen.getByRole('textbox', { name: /What is wrong/ }), { target: { value } })
const send = () => fireEvent.click(screen.getByRole('button', { name: 'Send' }))
const saved = () => Response.json({ id: target.versionId }, { status: 201 })
const sent = () =>
  server.mock.calls.map(([, init]) => ({
    key: new Headers(init?.headers).get('idempotency-key'),
    body: JSON.parse(String(init?.body)),
  }))

test('sends the text with the version on the screen and confirms it', async () => {
  server.mockImplementation(async () => saved())
  write('  A typo ')
  send()
  expect(await screen.findByText('Thank you, the report was sent')).toBeDefined()
  expect(server.mock.calls[0]?.[0]).toBe('/v1/operations/issues')
  expect(sent()).toMatchObject([{ body: { target, message: 'A typo' } }])
})

test('asks for a text before sending', () => {
  write('   ')
  send()
  expect(screen.getByText('Describe the issue first.')).toBeDefined()
  expect(server).not.toHaveBeenCalled()
})

test('keeps the text after a failure and retries it with the same key', async () => {
  server.mockRejectedValueOnce(new Error('offline')).mockImplementation(async () => saved())
  write('A typo')
  send()
  expect((await screen.findByRole('alert')).textContent).toContain('The report was not sent')
  expect(screen.getByRole('textbox')).toHaveProperty('value', 'A typo')
  send()
  await screen.findByText('Thank you, the report was sent')
  const [first, second] = sent()
  expect(first?.key).toBeTruthy()
  expect(second?.key).toBe(first?.key)
})
