export interface PromoRules {
  /** Null means every module. */
  moduleId: string | null
  startsAt: Date | null
  expiresAt: Date | null
  totalLimit: number | null
  perUserLimit: number | null
  disabledAt: Date | null
}

export type PromoRefusal =
  | 'promo_not_valid'
  | 'promo_expired'
  | 'promo_not_for_product'
  | 'promo_used_up'
  | 'promo_user_limit'

/** Rounded up to a whole amount, so only a full discount makes a purchase free. */
export const discountedAmount = (listAmount: number, discountPercent: number) =>
  Math.ceil((listAmount * (100 - discountPercent)) / 100)

/** Returns why the code cannot be used, or null when it can. */
export function promoRefusal(
  promo: PromoRules,
  purchase: {
    /** What the product opens. */
    moduleIds: readonly string[]
    now: Date
    /** Reserved and used redemptions, without the returned ones. */
    uses: { total: number; byUser: number }
  },
): PromoRefusal | null {
  const { moduleIds, now, uses } = purchase
  if (promo.disabledAt || (promo.startsAt && promo.startsAt > now)) return 'promo_not_valid'
  if (promo.expiresAt && promo.expiresAt <= now) return 'promo_expired'
  // A code for one module must not make a package with other modules cheaper.
  if (promo.moduleId && !moduleIds.every((id) => id === promo.moduleId)) {
    return 'promo_not_for_product'
  }
  if (promo.perUserLimit !== null && uses.byUser >= promo.perUserLimit) return 'promo_user_limit'
  if (promo.totalLimit !== null && uses.total >= promo.totalLimit) return 'promo_used_up'
  return null
}
