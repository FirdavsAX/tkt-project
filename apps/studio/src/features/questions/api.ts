import { ApiError, useApi } from '@exam-prep/app-core'
import { courseListSchema, topicListSchema } from '@exam-prep/contracts/catalog'
import {
  collectionListSchema,
  questionDetailSchema,
  questionListSchema,
  questionSetSchema,
  sourceListSchema,
  tagListSchema,
} from '@exam-prep/contracts/question-bank'
import {
  keepPreviousData,
  queryOptions,
  skipToken,
  useQueries,
  useQuery,
} from '@tanstack/react-query'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'

/** Every query of the bank starts with this key, so one call refreshes them all after a change. */
export const bankKey = ['question-bank'] as const
export const questionKey = (id: string) => [...bankKey, 'question', id]
export const setKey = (id: string) => [...bankKey, 'set', id]

export function useQuestionList(query: Record<string, string | number>) {
  const api = useApi()
  const params = new URLSearchParams(
    Object.entries(query).map(([name, value]) => [name, String(value)]),
  )
  return useQuery({
    queryKey: [...bankKey, 'list', params.toString()],
    queryFn: ({ signal }) =>
      api(questionListSchema, `/v1/question-bank/questions?${params}`, { signal }),
    placeholderData: keepPreviousData,
  })
}

export function useQuestion(id: string) {
  const api = useApi()
  return useQuery({
    queryKey: questionKey(id),
    queryFn: () => api(questionDetailSchema, `/v1/question-bank/questions/${id}`),
  })
}

export function useQuestionSet(id: string | null | undefined) {
  const api = useApi()
  return useQuery({
    queryKey: setKey(id ?? ''),
    queryFn: id ? () => api(questionSetSchema, `/v1/question-bank/sets/${id}`) : skipToken,
  })
}

export function useTags() {
  const api = useApi()
  return useQuery({
    queryKey: [...bankKey, 'tags'],
    queryFn: () => api(tagListSchema, '/v1/question-bank/tags'),
    select: ({ items }) => items,
  })
}

export function useCollections() {
  const api = useApi()
  return useQuery({
    queryKey: [...bankKey, 'collections'],
    queryFn: () => api(collectionListSchema, '/v1/question-bank/collections'),
    select: ({ items }) => items,
  })
}

export function useSources() {
  const api = useApi()
  return useQuery({
    queryKey: [...bankKey, 'sources'],
    queryFn: () => api(sourceListSchema, '/v1/question-bank/sources'),
    select: ({ items }) => items,
  })
}

export function useCourses() {
  const api = useApi()
  return useQuery({
    queryKey: ['question-catalog', 'courses'],
    queryFn: () => api(courseListSchema, '/v1/catalog/courses'),
    select: ({ courses }) => courses,
  })
}

function useTopicOptions() {
  const api = useApi()
  return (moduleId: string) =>
    queryOptions({
      queryKey: ['question-catalog', 'topics', moduleId],
      queryFn: moduleId
        ? () => api(topicListSchema, `/v1/catalog/studio/modules/${moduleId}/topics`)
        : skipToken,
    })
}

export function useTopics(moduleId: string) {
  const options = useTopicOptions()
  return useQuery({ ...options(moduleId), select: ({ topics }) => topics })
}

/** Topic titles by ID. A title is missing until its module's topics load. */
export function useTopicTitles(moduleIds: string[]): ReadonlyMap<string, string> {
  const options = useTopicOptions()
  const results = useQueries({ queries: [...new Set(moduleIds)].map(options) })
  return new Map(
    results.flatMap(({ data }) => data?.topics.map(({ id, title }) => [id, title] as const) ?? []),
  )
}

/** Not every browser has Uzbek dates, and those that lack them print the month as "M01". */
export function useDateFormat(options: Intl.DateTimeFormatOptions = {}) {
  const { i18n } = useTranslation()
  const locale = i18n.language === 'en' ? 'en-GB' : 'ru-RU'
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    ...options,
  })
}

export function useErrorText() {
  const { t, i18n } = useTranslation('questions')
  return (error: Error) => {
    const key = `errors.${error instanceof ApiError ? error.code : ''}`
    return i18n.exists(key, { ns: 'questions' }) ? t(key) : t('errors.other')
  }
}

/** Gives a retry of the same request the same key, so it cannot create a second copy. */
export function useIdempotencyKey() {
  const attempt = useRef({ body: '', key: '' })
  return {
    headersFor(body: unknown) {
      const text = JSON.stringify(body)
      if (attempt.current.body !== text) {
        attempt.current = { body: text, key: crypto.randomUUID() }
      }
      return { 'Idempotency-Key': attempt.current.key }
    },
    /** Call it after success, so that the same request may run again on purpose. */
    finish() {
      attempt.current = { body: '', key: '' }
    },
  }
}
