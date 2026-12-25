import { ApiError, noContent, useApi, useFormatDate } from '@exam-prep/app-core'
import { courseListSchema } from '@exam-prep/contracts/catalog'
import { offerListSchema, type SalesChannel } from '@exam-prep/contracts/commerce-prices'
import {
  type CreatePurchase,
  ownPurchasesSchema,
  purchaseRequestSchema,
  quoteSchema,
} from '@exam-prep/contracts/commerce-requests'
import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { isInTelegram } from '../../app/telegram'

const purchaseKey = ['purchase'] as const

/** The server decides by it whether to show prices, so every sales request sends it. */
const channelQuery = () => {
  const channel: SalesChannel = isInTelegram() ? 'mini_app' : 'web'
  return `channel=${channel}`
}

/** Everything the sales screens show. `data` is there only when all of it has loaded. */
export function useSales() {
  const api = useApi()
  const [offers, own, courses] = useQueries({
    queries: [
      {
        queryKey: [...purchaseKey, 'offers'],
        queryFn: () => api(offerListSchema, `/v1/commerce/offers?${channelQuery()}`),
      },
      {
        queryKey: [...purchaseKey, 'own'],
        queryFn: () => api(ownPurchasesSchema, `/v1/commerce/requests/mine?${channelQuery()}`),
      },
      {
        queryKey: [...purchaseKey, 'courses'],
        queryFn: () => api(courseListSchema, '/v1/catalog/courses'),
      },
    ],
  })
  const queries = [offers, own, courses]
  const data = offers.data &&
    own.data &&
    courses.data && {
      // An admin can switch sales off between the two requests.
      salesOpen: offers.data.salesOpen && own.data.salesOpen,
      offers: offers.data.offers,
      own: own.data,
      modules: courses.data.courses.flatMap(({ modules }) => modules),
    }
  return {
    data,
    isError: queries.some(({ isError }) => isError),
    isFetching: queries.some(({ isFetching }) => isFetching),
    refetch: () => void Promise.all(queries.map(({ refetch }) => refetch())),
  }
}

export type Sales = NonNullable<ReturnType<typeof useSales>['data']>

export function useQuote() {
  const api = useApi()
  return useMutation({
    mutationFn: (body: CreatePurchase) =>
      api(quoteSchema, `/v1/commerce/quotes?${channelQuery()}`, { method: 'POST', body }),
  })
}

export function useCreateRequest() {
  const api = useApi()
  const queryClient = useQueryClient()
  // A retry of the same purchase keeps its key, so it cannot create a second request.
  const attempt = useRef({ body: '', key: '' })
  return useMutation({
    mutationFn: (body: CreatePurchase) => {
      const text = JSON.stringify(body)
      if (attempt.current.body !== text) {
        attempt.current = { body: text, key: crypto.randomUUID() }
      }
      return api(purchaseRequestSchema, `/v1/commerce/requests?${channelQuery()}`, {
        method: 'POST',
        headers: { 'Idempotency-Key': attempt.current.key },
        body,
      })
    },
    onSuccess: async ({ status }) => {
      attempt.current = { body: '', key: '' }
      // New access changes what every other screen shows.
      await queryClient.invalidateQueries(
        status === 'confirmed' ? undefined : { queryKey: purchaseKey },
      )
    },
    onError: (error) => {
      // The price, the switch or an earlier request changed, so the screen is out of date.
      if (error instanceof ApiError && error.status !== null) {
        void queryClient.invalidateQueries({ queryKey: purchaseKey })
      }
    },
  })
}

export function useCancelRequest(onCancelled: () => void) {
  const api = useApi()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      api(noContent, `/v1/commerce/requests/${id}/cancel`, { method: 'POST' }),
    // Runs before the refresh below, which takes the request and its dialog off the screen.
    onSuccess: onCancelled,
    // An admin may have decided first, so a refusal needs the new state too.
    onSettled: () => queryClient.invalidateQueries({ queryKey: purchaseKey }),
  })
}

export function useErrorText() {
  const { t, i18n } = useTranslation('purchase')
  return (error: Error) => {
    const key = `errors.${error instanceof ApiError ? error.code : ''}`
    return i18n.exists(key, { ns: 'purchase' }) ? t(key) : t('errors.other')
  }
}

export function useFormats() {
  const { t, i18n } = useTranslation('purchase')
  // Not every browser has Uzbek formats. The Russian ones look the same.
  const locale = i18n.language === 'en' ? 'en-GB' : 'ru-RU'
  const number = new Intl.NumberFormat(locale)
  const date = useFormatDate({ time: true })
  return {
    money: (amount: number) => t('money', { amount: number.format(amount) }),
    date,
  }
}

/** Short enough to write next to a payment. Studio shows the same number. */
export const requestNumber = (id: string) => id.slice(0, 8).toUpperCase()
