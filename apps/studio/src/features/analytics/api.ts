import { useApi } from '@exam-prep/app-core'
import {
  analyticsOverviewSchema,
  analyticsPeriodSchema,
  type analyticsPeriods,
  analyticsSalesSchema,
  type QuestionResultsQuery,
  questionResultsSchema,
} from '@exam-prep/contracts/analytics'
import { courseListSchema } from '@exam-prep/contracts/catalog'
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router'

const analyticsKey = 'analytics'

export type Days = (typeof analyticsPeriods)[number]

/** The period lives in the address, so both pages and a shared link show the same one. */
export function useDays(): Days {
  const [params] = useSearchParams()
  return analyticsPeriodSchema.catch('30').parse(params.get('days'))
}

export function useOverview(days: Days) {
  const api = useApi()
  return useQuery({
    queryKey: [analyticsKey, 'overview', days],
    queryFn: ({ signal }) =>
      api(analyticsOverviewSchema, `/v1/operations/analytics/overview?days=${days}`, { signal }),
    placeholderData: keepPreviousData,
  })
}

export function useSales(days: Days) {
  const api = useApi()
  return useQuery({
    queryKey: [analyticsKey, 'sales', days],
    queryFn: ({ signal }) =>
      api(analyticsSalesSchema, `/v1/operations/analytics/sales?days=${days}`, { signal }),
    placeholderData: keepPreviousData,
  })
}

export function useQuestionResults(
  query: Pick<QuestionResultsQuery, 'days' | 'sort' | 'direction'> & { moduleId: string },
) {
  const api = useApi()
  const { moduleId, ...rest } = query
  const params = new URLSearchParams({ ...rest, ...(moduleId && { moduleId }) }).toString()
  return useInfiniteQuery({
    queryKey: [analyticsKey, 'questions', params],
    queryFn: ({ pageParam, signal }) =>
      api(
        questionResultsSchema,
        `/v1/operations/analytics/questions?${params}&offset=${pageParam}`,
        { signal },
      ),
    initialPageParam: 0,
    getNextPageParam: ({ total }, pages) => {
      const loaded = pages.reduce((sum, page) => sum + page.questions.length, 0)
      return loaded < total ? loaded : undefined
    },
    placeholderData: keepPreviousData,
  })
}

export function useModules() {
  const api = useApi()
  return useQuery({
    queryKey: [analyticsKey, 'modules'],
    queryFn: ({ signal }) => api(courseListSchema, '/v1/catalog/courses', { signal }),
    select: ({ courses }) => courses.flatMap((course) => course.modules),
  })
}
