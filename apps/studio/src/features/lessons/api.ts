import { ApiError, noContent, useApi } from '@exam-prep/app-core'
import { assessmentListSchema } from '@exam-prep/contracts/assessment-authoring'
import {
  lessonViewSchema,
  studioLessonListSchema,
  studioLessonSchema,
} from '@exam-prep/contracts/catalog'
import { studioDeckListSchema } from '@exam-prep/contracts/learning-flashcards'
import { useToast } from '@exam-prep/ui/components'
import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

/** Lessons and decks point to each other, so every change refreshes both. */
export const builderKey = ['builder'] as const
export const lessonsKey = (moduleId: string) => [...builderKey, 'lessons', moduleId]

export function useLessons(moduleId: string) {
  const api = useApi()
  return useQuery({
    queryKey: lessonsKey(moduleId),
    queryFn: moduleId
      ? () => api(studioLessonListSchema, `/v1/catalog/studio/modules/${moduleId}/lessons`)
      : skipToken,
  })
}

export function useLesson(id: string) {
  const api = useApi()
  return useQuery({
    queryKey: [...builderKey, 'lesson', id],
    queryFn: () => api(studioLessonSchema, `/v1/catalog/studio/lessons/${id}`),
  })
}

export function useLessonPreview(id: string, versionId: string | null) {
  const api = useApi()
  const query = versionId ? `?${new URLSearchParams({ versionId })}` : ''
  return useQuery({
    queryKey: [...builderKey, 'lesson-preview', id, versionId],
    queryFn: () => api(lessonViewSchema, `/v1/catalog/studio/lessons/${id}/preview${query}`),
  })
}

export function useDecks(moduleId: string) {
  const api = useApi()
  return useQuery({
    queryKey: [...builderKey, 'decks', moduleId],
    queryFn: moduleId
      ? () => api(studioDeckListSchema, `/v1/learning/studio/decks?moduleId=${moduleId}`)
      : skipToken,
  })
}

export function useTests(moduleId: string) {
  const api = useApi()
  return useQuery({
    queryKey: [...builderKey, 'tests', moduleId],
    queryFn: moduleId
      ? () => api(assessmentListSchema, `/v1/assessment/studio/assessments?moduleId=${moduleId}`)
      : skipToken,
  })
}

export function useErrorText() {
  const { t, i18n } = useTranslation('lessons')
  return (error: Error) => {
    const key = `errors.${error instanceof ApiError ? error.code : ''}`
    return i18n.exists(key, { ns: 'lessons' }) ? t(key) : t('errors.other')
  }
}

/**
 * One change on the server. It ends when the screen shows the new data. A dialog shows the error
 * itself, because it covers toasts.
 */
export function useChange<Input = void, Result = unknown>(
  send: (input: Input) => Promise<Result>,
  options: { done?: string; inDialog?: boolean; onDone?: (result: Result) => void } = {},
) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const errorText = useErrorText()
  return useMutation({
    mutationFn: send,
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: builderKey })
      if (options.done) toast(options.done)
      options.onDone?.(result)
    },
    onError: (error) => {
      if (!options.inDialog) toast(errorText(error), 'danger')
      // The refusal can mean that the screen is out of date.
      void queryClient.invalidateQueries({ queryKey: builderKey })
    },
  })
}

/** Shows the new order at once and sends quick moves one after another. */
export function useReorder<Data>(
  queryKey: readonly unknown[],
  path: `/v1/${string}`,
  apply: (data: Data, ids: string[]) => Data,
) {
  const api = useApi()
  const queryClient = useQueryClient()
  const toast = useToast()
  const errorText = useErrorText()
  const mutationKey = [...builderKey, 'reorder', path]
  return useMutation({
    mutationKey,
    scope: { id: path },
    mutationFn: (ids: string[]) => api(noContent, path, { method: 'PUT', body: { ids } }),
    onMutate: (ids) => {
      void queryClient.cancelQueries({ queryKey })
      queryClient.setQueryData<Data>(queryKey, (data) => data && apply(data, ids))
    },
    onError: (error) => toast(errorText(error), 'danger'),
    onSettled: () => {
      // An answer that comes between two moves would show the older order for a moment.
      if (queryClient.isMutating({ mutationKey }) === 1) {
        void queryClient.invalidateQueries({ queryKey: builderKey })
      }
    },
  })
}

/** The items in the order of `ids`. */
export function inOrder<Item extends { id: string }>(items: Item[], ids: string[]) {
  const places = new Map(ids.map((id, place) => [id, place]))
  return items.toSorted((a, b) => (places.get(a.id) ?? 0) - (places.get(b.id) ?? 0))
}

export function swap<Item>(items: readonly Item[], from: number, to: number): Item[] {
  return items.map((item, index) => {
    const other = index === from ? to : index === to ? from : index
    return items[other] ?? item
  })
}
