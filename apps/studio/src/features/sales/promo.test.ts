import type { PromoCode } from '@exam-prep/contracts/commerce-promo'
import { expect, test } from 'vitest'
import { changesOf, emptyForm, promoState, readForm, toForm } from './promo'

const promo = (values: Partial<PromoCode> = {}): PromoCode => ({
  id: '00000000-0000-4000-8000-000000000001',
  code: 'NEW20',
  discountPercent: 20,
  moduleId: null,
  startsAt: null,
  expiresAt: null,
  totalLimit: 10,
  perUserLimit: null,
  isEnabled: true,
  useCount: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  ...values,
})

test('a code works through its last day', () => {
  const { data } = readForm({
    ...emptyForm,
    code: 'new20',
    discountPercent: '20',
    firstDay: '2026-03-01',
    lastDay: '2026-03-31',
  })
  expect(data?.code).toBe('NEW20')
  expect(data?.startsAt).toBe(new Date(2026, 2, 1).toISOString())
  expect(data?.expiresAt).toBe(new Date(2026, 3, 1).toISOString())
  const form = toForm(
    promo({ startsAt: data?.startsAt ?? null, expiresAt: data?.expiresAt ?? null }),
  )
  expect([form.firstDay, form.lastDay]).toEqual(['2026-03-01', '2026-03-31'])
})

test('names every field to correct', () => {
  const { data, invalid } = readForm({
    ...emptyForm,
    code: 'ё',
    discountPercent: '0',
    firstDay: '2026-03-02',
    lastDay: '2026-03-01',
    totalLimit: '1.5',
  })
  expect(data).toBeUndefined()
  expect([...invalid].sort()).toEqual(['code', 'discountPercent', 'lastDay', 'totalLimit'])
  expect(readForm(emptyForm).invalid).toEqual(new Set(['code', 'discountPercent']))
})

test('sends only what changed', () => {
  const before = toForm(promo({ expiresAt: '2026-03-01T15:30:00.000Z' }))
  const after = { ...before, discountPercent: '30', totalLimit: '' }
  const { data } = readForm(after)
  expect(data && changesOf(before, after, data)).toEqual({ discountPercent: 30, totalLimit: null })
})

test('tells why a code does not work', () => {
  const now = new Date('2026-02-01T00:00:00.000Z')
  const state = (values: Partial<PromoCode>) => promoState(promo(values), now)
  expect(state({})).toBe('active')
  expect(state({ startsAt: '2026-02-02T00:00:00.000Z' })).toBe('planned')
  expect(state({ expiresAt: now.toISOString() })).toBe('expired')
  expect(state({ useCount: 10 })).toBe('usedUp')
  expect(state({ isEnabled: false, useCount: 10 })).toBe('disabled')
})
