import {
  type CreatePromoCode,
  createPromoCodeSchema,
  type PromoCode,
  type UpdatePromoCode,
} from '@exam-prep/contracts/commerce-promo'

export type PromoForm = {
  code: string
  discountPercent: string
  moduleId: string
  /** Days as a date field gives them. The code still works on the last one. */
  firstDay: string
  lastDay: string
  totalLimit: string
  perUserLimit: string
}

export const emptyForm: PromoForm = {
  code: '',
  discountPercent: '',
  moduleId: '',
  firstDay: '',
  lastDay: '',
  totalLimit: '',
  perUserLimit: '',
}

const two = (value: number) => String(value).padStart(2, '0')
const toDay = (date: Date) =>
  `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`

/** Midnight at the start of the day, in the admin's time zone. */
function startOf(day: string, addDays = 0) {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number)
  return new Date(year, month - 1, date + addDays).toISOString()
}

/** The server keeps the first moment when the code no longer works. */
export const lastMoment = (expiresAt: string) =>
  new Date(new Date(expiresAt).getTime() - 1).toISOString()

export const toForm = (promo: PromoCode): PromoForm => ({
  code: promo.code,
  discountPercent: String(promo.discountPercent),
  moduleId: promo.moduleId ?? '',
  firstDay: promo.startsAt ? toDay(new Date(promo.startsAt)) : '',
  lastDay: promo.expiresAt ? toDay(new Date(lastMoment(promo.expiresAt))) : '',
  totalLimit: promo.totalLimit === null ? '' : String(promo.totalLimit),
  perUserLimit: promo.perUserLimit === null ? '' : String(promo.perUserLimit),
})

const limit = (text: string) => (text.trim() === '' ? null : Number(text))

/** Checks the form with the contract. `invalid` names the fields to correct. */
export function readForm(form: PromoForm): {
  data?: CreatePromoCode
  invalid: ReadonlySet<keyof PromoForm>
} {
  const parsed = createPromoCodeSchema.safeParse({
    code: form.code,
    discountPercent: form.discountPercent.trim() === '' ? null : Number(form.discountPercent),
    moduleId: form.moduleId || null,
    startsAt: form.firstDay ? startOf(form.firstDay) : null,
    expiresAt: form.lastDay ? startOf(form.lastDay, 1) : null,
    totalLimit: limit(form.totalLimit),
    perUserLimit: limit(form.perUserLimit),
  })
  const invalid = new Set(
    parsed.error?.issues.map(({ path }) => {
      const name = String(path[0])
      return (
        name === 'startsAt' ? 'firstDay' : name === 'expiresAt' ? 'lastDay' : name
      ) as keyof PromoForm
    }),
  )
  if (form.firstDay && form.lastDay && form.lastDay < form.firstDay) invalid.add('lastDay')
  return invalid.size === 0 && parsed.data ? { data: parsed.data, invalid } : { invalid }
}

/** Only what the admin changed, so a time set elsewhere is not rounded to a whole day. */
export function changesOf(before: PromoForm, after: PromoForm, data: CreatePromoCode) {
  const changed = (name: keyof PromoForm) => before[name] !== after[name]
  return {
    ...(changed('discountPercent') && { discountPercent: data.discountPercent }),
    ...(changed('moduleId') && { moduleId: data.moduleId }),
    ...(changed('firstDay') && { startsAt: data.startsAt }),
    ...(changed('lastDay') && { expiresAt: data.expiresAt }),
    ...(changed('totalLimit') && { totalLimit: data.totalLimit }),
    ...(changed('perUserLimit') && { perUserLimit: data.perUserLimit }),
  } satisfies UpdatePromoCode
}

/** Why the code works or not right now, in the order the admin would check. */
export function promoState(promo: PromoCode, now = new Date()) {
  if (!promo.isEnabled) return 'disabled'
  if (promo.expiresAt && new Date(promo.expiresAt) <= now) return 'expired'
  if (promo.totalLimit !== null && promo.useCount >= promo.totalLimit) return 'usedUp'
  if (promo.startsAt && new Date(promo.startsAt) > now) return 'planned'
  return 'active'
}
