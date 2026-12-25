import { expect, test } from 'vitest'
import { discountedAmount, type PromoRules, promoRefusal } from './promo'

const now = new Date('2030-01-10T00:00:00Z')
const day = (date: number) => new Date(Date.UTC(2030, 0, date))
const open: PromoRules = {
  moduleId: null,
  startsAt: null,
  expiresAt: null,
  totalLimit: null,
  perUserLimit: null,
  disabledAt: null,
}
const check = (rules: Partial<PromoRules>, total = 0, byUser = 0, moduleIds = ['a']) =>
  promoRefusal({ ...open, ...rules }, { moduleIds, now, uses: { total, byUser } })

test.each([
  [100_000, 20, 80_000],
  [99_999, 50, 50_000],
  [1, 99, 1],
  [100_000, 100, 0],
  [1_000_000_000, 1, 990_000_000],
])('%i with %i%% off costs %i', (list, percent, final) => {
  expect(discountedAmount(list, percent)).toBe(final)
})

test('a code works only while it is enabled and in its dates', () => {
  expect(check({})).toBeNull()
  expect(check({ startsAt: now, expiresAt: day(11) })).toBeNull()
  expect(check({ disabledAt: day(9) })).toBe('promo_not_valid')
  expect(check({ startsAt: day(11) })).toBe('promo_not_valid')
  expect(check({ expiresAt: now })).toBe('promo_expired')
})

test('a code for one module fits only products that open nothing else', () => {
  expect(check({ moduleId: 'a' })).toBeNull()
  expect(check({ moduleId: 'b' })).toBe('promo_not_for_product')
  expect(check({ moduleId: 'a' }, 0, 0, ['a', 'b'])).toBe('promo_not_for_product')
  expect(check({}, 0, 0, ['a', 'b'])).toBeNull()
})

test('the total and personal limits are never passed', () => {
  expect(check({ totalLimit: 2 }, 1)).toBeNull()
  expect(check({ totalLimit: 2 }, 2)).toBe('promo_used_up')
  expect(check({ perUserLimit: 1 }, 5, 0)).toBeNull()
  expect(check({ perUserLimit: 1 }, 5, 1)).toBe('promo_user_limit')
})
