import { ApiError, useApi } from '@exam-prep/app-core'
import { priceListSchema, salesSettingsSchema } from '@exam-prep/contracts/commerce-prices'
import { productListSchema } from '@exam-prep/contracts/commerce-products'
import { promoCodeListSchema, promoRedemptionListSchema } from '@exam-prep/contracts/commerce-promo'
import {
  type PurchaseStatus,
  staffPurchaseListSchema,
} from '@exam-prep/contracts/commerce-requests'
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

/** Every query here starts with this key, so one call refreshes them all after a change. */
export const salesKey = ['sales'] as const
export const settingsKey = [...salesKey, 'settings'] as const

export const pageSize = 50

export function useRequests(status: PurchaseStatus | '', page: number) {
  const api = useApi()
  const params = new URLSearchParams({
    limit: String(pageSize),
    offset: String((page - 1) * pageSize),
    ...(status && { status }),
  })
  return useQuery({
    queryKey: [...salesKey, 'requests', params.toString()],
    queryFn: () => api(staffPurchaseListSchema, `/v1/commerce/requests?${params}`),
    placeholderData: keepPreviousData,
  })
}

export function useProducts() {
  const api = useApi()
  return useQuery({
    queryKey: [...salesKey, 'products'],
    queryFn: () => api(productListSchema, '/v1/commerce/products'),
    select: ({ products }) => products,
  })
}

export function usePrices() {
  const api = useApi()
  return useQuery({
    queryKey: [...salesKey, 'prices'],
    queryFn: () => api(priceListSchema, '/v1/commerce/prices'),
    select: ({ prices }) => prices,
  })
}

export function usePromoCodes() {
  const api = useApi()
  return useQuery({
    queryKey: [...salesKey, 'promo-codes'],
    queryFn: () => api(promoCodeListSchema, '/v1/commerce/promo-codes'),
    select: ({ promoCodes }) => promoCodes,
  })
}

export function useRedemptions(promoCodeId: string) {
  const api = useApi()
  return useInfiniteQuery({
    queryKey: [...salesKey, 'redemptions', promoCodeId],
    queryFn: ({ pageParam }) =>
      api(
        promoRedemptionListSchema,
        `/v1/commerce/promo-codes/${promoCodeId}/redemptions?limit=${pageSize}&offset=${pageParam}`,
      ),
    initialPageParam: 0,
    getNextPageParam: ({ hasMore }, pages) => (hasMore ? pages.length * pageSize : undefined),
  })
}

export function useSalesSettings() {
  const api = useApi()
  return useQuery({
    queryKey: settingsKey,
    queryFn: () => api(salesSettingsSchema, '/v1/commerce/sales-settings'),
  })
}

export function useErrorText() {
  const { t, i18n } = useTranslation('sales')
  return (error: Error) => {
    const key = `errors.${error instanceof ApiError ? error.code : ''}`
    return i18n.exists(key, { ns: 'sales' }) ? t(key) : t('errors.other')
  }
}

/** Not every browser has Uzbek numbers. The Russian ones look the same. */
export function useMoney() {
  const { t, i18n } = useTranslation('sales')
  const number = new Intl.NumberFormat(i18n.language === 'en' ? 'en-GB' : 'ru-RU')
  return (amount: number) => t('money', { amount: number.format(amount) })
}

/** The student sees the same number and sends it with the receipt. */
export const requestNumber = (id: string) => id.slice(0, 8).toUpperCase()
