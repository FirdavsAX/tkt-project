import { expect, test } from 'vitest'
import {
  defaultDeviceLimits,
  hasDeviceLimits,
  replacementAllowance,
  sessionsToPause,
} from './devices'
import { hmac, toHex } from './hmac'
import { readInitData } from './init-data'

const now = new Date('2026-12-24T12:00:00Z')
const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000)
const allowance = (days: number[], resetAt: Date | null = null, replacements = 3) =>
  replacementAllowance(days.map(daysAgo), {
    limits: { ...defaultDeviceLimits, replacements },
    resetAt,
    now,
  })

test('replacements count only inside the window', () => {
  expect(allowance([])).toEqual({ left: 3, nextAt: null })
  expect(allowance([1, 29, 31])).toEqual({ left: 1, nextAt: null })
  expect(allowance([1, 20, 5])).toEqual({ left: 0, nextAt: daysAgo(-10) })
})

test('a reset forgives earlier replacements only', () => {
  expect(allowance([1, 5, 20], daysAgo(3)).left).toBe(2)
})

test('a lowered limit waits until enough replacements leave the window', () => {
  expect(allowance([1, 5, 20], null, 1)).toEqual({ left: 0, nextAt: daysAgo(-29) })
  expect(allowance([], null, 0)).toEqual({ left: 0, nextAt: null })
})

test('limits apply to students without a staff role', () => {
  expect(hasDeviceLimits(['student'])).toBe(true)
  expect(hasDeviceLimits(['student', 'methodist'])).toBe(false)
  expect(hasDeviceLimits(['admin'])).toBe(false)
})

test('the oldest other sessions pause first', () => {
  const active = [
    { id: 'old', refreshedAt: daysAgo(3) },
    { id: 'current', refreshedAt: daysAgo(9) },
    { id: 'recent', refreshedAt: daysAgo(1) },
  ]
  expect(sessionsToPause(active, 'current', 1)).toEqual(['recent', 'old'])
  expect(sessionsToPause(active, 'current', 2)).toEqual(['old'])
  expect(sessionsToPause(active, 'current', 3)).toEqual([])
})

const botToken = '1:bot-token'
const seconds = (date: Date) => Math.floor(date.getTime() / 1000)

async function initData(fields: Record<string, string>, token = botToken) {
  const text = Object.entries(fields)
    .map(([key, value]) => `${key}=${value}`)
    .sort()
    .join('\n')
  const hash = toHex(await hmac(await hmac('WebAppData', token), text))
  return new URLSearchParams({ ...fields, hash }).toString()
}

test('launch data signed by Telegram gives the user', async () => {
  const user = JSON.stringify({ id: 7_000_000_001, first_name: 'Ali & Vali', last_name: "G'ani" })
  // `signature` belongs to another check but is covered by the hash.
  const data = await initData({ user, auth_date: `${seconds(now)}`, signature: 'x', query_id: 'q' })
  expect(await readInitData(data, botToken, now)).toEqual({
    id: 7_000_000_001n,
    name: "Ali & Vali G'ani",
    botAllowed: false,
  })
  expect(await readInitData(data.replace('7000000001', '7000000002'), botToken, now)).toBeNull()
  expect(await readInitData(data, '2:other-bot', now)).toBeNull()
})

test('launch data without a hash, a user or a fresh date is refused', async () => {
  const user = JSON.stringify({ id: 1, first_name: 'A' })
  const refused = [
    '',
    `user=${user}&auth_date=${seconds(now)}`,
    await initData({ user }),
    await initData({ auth_date: `${seconds(now)}` }),
    await initData({ user, auth_date: `${seconds(now) - 3601}` }),
    await initData({ user, auth_date: `${seconds(now) + 120}` }),
  ]
  for (const data of refused) expect(await readInitData(data, botToken, now)).toBeNull()
})
