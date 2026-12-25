import { ApiError, useApi } from '@exam-prep/app-core'
import { courseListSchema, moduleDetailSchema } from '@exam-prep/contracts/catalog'
import { offerListSchema, type SalesChannel } from '@exam-prep/contracts/commerce-prices'
import { useQuery } from '@tanstack/react-query'
import { isInTelegram } from '../../app/telegram'

export function useCourses() {
  const api = useApi()
  return useQuery({
    queryKey: ['catalog', 'courses'],
    queryFn: () => api(courseListSchema, '/v1/catalog/courses'),
  })
}

export function useModule(moduleId: string | undefined) {
  const api = useApi()
  return useQuery({
    queryKey: ['catalog', 'module', moduleId],
    queryFn: () => api(moduleDetailSchema, `/v1/catalog/modules/${moduleId}`),
    enabled: moduleId !== undefined,
  })
}

/** Where a closed module can be bought, or null when nothing may point to a purchase. */
export function usePurchasePath(moduleId: string): string | null {
  const api = useApi()
  const channel: SalesChannel = isInTelegram() ? 'mini_app' : 'web'
  const { data } = useQuery({
    queryKey: ['catalog', 'offers', channel],
    queryFn: () => api(offerListSchema, `/v1/commerce/offers?channel=${channel}`),
  })
  if (!data?.salesOpen) return null
  const offers = data.offers.filter(({ moduleIds }) => moduleIds.includes(moduleId))
  const [offer] = offers
  if (!offer) return null
  return offers.length === 1 ? `/purchase/${offer.productId}` : '/purchase'
}

/** The address is wrong or the content was archived, so trying again will not help. */
export const isMissing = (error: Error | null) =>
  error instanceof ApiError && (error.status === 404 || error.code === 'invalid_request')
