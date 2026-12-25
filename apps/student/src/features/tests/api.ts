import { ApiError, noContent, useApi } from '@exam-prep/app-core'
import {
  type Attempt,
  attemptListSchema,
  attemptSchema,
  attemptSummarySchema,
  type SaveAnswers,
  studentAssessmentListSchema,
  studentAssessmentSchema,
} from '@exam-prep/contracts/assessment-attempts'
import { courseListSchema } from '@exam-prep/contracts/catalog'
import { dueCardsSchema } from '@exam-prep/contracts/learning-flashcards'
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'

const testsKey = ['tests'] as const
const attemptKey = (id: string) => [...testsKey, 'attempt', id] as const
const historyPageSize = 20

/** The server's clock is compared with this device's at the moment the answer came. */
export type LoadedAttempt = { attempt: Attempt; receivedAt: number }
const loaded = (attempt: Attempt): LoadedAttempt => ({ attempt, receivedAt: Date.now() })

export function useModules() {
  const api = useApi()
  return useQuery({
    queryKey: [...testsKey, 'modules'],
    queryFn: async ({ signal }) => {
      const { courses } = await api(courseListSchema, '/v1/catalog/courses', { signal })
      return courses.flatMap(({ modules }) => modules)
    },
  })
}

export function useTests(moduleId: string) {
  const api = useApi()
  return useQuery({
    queryKey: [...testsKey, 'list', moduleId],
    queryFn: ({ signal }) =>
      api(studentAssessmentListSchema, `/v1/assessment/assessments?moduleId=${moduleId}`, {
        signal,
      }),
    select: ({ assessments }) => assessments,
  })
}

export function useTest(id: string) {
  const api = useApi()
  return useQuery({
    queryKey: [...testsKey, 'one', id],
    queryFn: ({ signal }) =>
      api(studentAssessmentSchema, `/v1/assessment/assessments/${id}`, { signal }),
  })
}

/** The review screens load the same under this key. */
export function useDueCards() {
  const api = useApi()
  return useQuery({
    queryKey: ['review', 'due'],
    queryFn: () => api(dueCardsSchema, '/v1/learning/cards/due?limit=1'),
    select: ({ total }) => total,
  })
}

/** The newest attempts at every test, or at one of them. */
export function useRecentAttempts(assessmentId?: string) {
  const api = useApi()
  const filter = assessmentId ? `&assessmentId=${assessmentId}` : ''
  return useQuery({
    queryKey: [...testsKey, 'recent', assessmentId],
    queryFn: ({ signal }) =>
      api(attemptListSchema, `/v1/assessment/attempts?limit=100${filter}`, { signal }),
    select: ({ attempts }) => attempts,
  })
}

export function useHistory() {
  const api = useApi()
  return useInfiniteQuery({
    queryKey: [...testsKey, 'history'],
    queryFn: ({ pageParam, signal }) =>
      api(
        attemptListSchema,
        `/v1/assessment/attempts?limit=${historyPageSize}&offset=${pageParam}`,
        { signal },
      ),
    initialPageParam: 0,
    getNextPageParam: ({ total }, pages) => {
      const offset = pages.length * historyPageSize
      return offset < total ? offset : undefined
    },
  })
}

export function useAttempt(id: string, { refetchInterval }: { refetchInterval: number | false }) {
  const api = useApi()
  return useQuery({
    queryKey: attemptKey(id),
    queryFn: async ({ signal }) =>
      loaded(await api(attemptSchema, `/v1/assessment/attempts/${id}`, { signal })),
    refetchInterval,
    // A failure has to reach the screen, also when the browser says it is offline.
    networkMode: 'always',
  })
}

export function useStartAttempt(assessmentId: string) {
  const api = useApi()
  const queryClient = useQueryClient()
  // A retry keeps its key, so it cannot use up a second attempt.
  const key = useRef('')
  return useMutation({
    networkMode: 'always',
    mutationFn: () => {
      key.current ||= crypto.randomUUID()
      return api(attemptSchema, `/v1/assessment/assessments/${assessmentId}/attempts`, {
        method: 'POST',
        headers: { 'Idempotency-Key': key.current },
      })
    },
    onSuccess: (attempt) => {
      key.current = ''
      queryClient.setQueryData(attemptKey(attempt.id), loaded(attempt))
    },
    onError: (error) => {
      // The access, the limit or the test itself changed, so the screen is out of date.
      if (error instanceof ApiError && error.status !== null && error.status < 500) {
        key.current = ''
        void queryClient.invalidateQueries({ queryKey: [...testsKey, 'one', assessmentId] })
      }
    },
  })
}

export function useSaveAnswers(attemptId: string) {
  const api = useApi()
  const queryClient = useQueryClient()
  return async (answers: SaveAnswers['answers']) => {
    await api(noContent, `/v1/assessment/attempts/${attemptId}/answers`, {
      method: 'PUT',
      body: { answers } satisfies SaveAnswers,
    })
    const saved = new Map(answers.map((answer) => [answer.attemptQuestionId, answer.optionKey]))
    queryClient.setQueryData<LoadedAttempt>(attemptKey(attemptId), (current) => {
      if (current?.attempt.status !== 'in_progress') return current
      const questions = current.attempt.questions.map((question) => ({
        ...question,
        selectedOptionKey: saved.get(question.id) ?? question.selectedOptionKey,
      }))
      return { ...current, attempt: { ...current.attempt, questions } }
    })
  }
}

/** `sendAnswers` runs first, because only answers the server has are graded. */
export function useSubmitAttempt(attemptId: string, sendAnswers: () => Promise<boolean>) {
  const api = useApi()
  return useMutation({
    networkMode: 'always',
    mutationFn: async () => {
      if (!(await sendAnswers())) throw new ApiError('network', null, 'Some answers were not sent')
      return api(attemptSummarySchema, `/v1/assessment/attempts/${attemptId}/submit`, {
        method: 'POST',
      })
    },
  })
}

export function useErrorText() {
  const { t, i18n } = useTranslation('tests')
  return (error: Error) => {
    const key = `errors.${error instanceof ApiError ? error.code : ''}`
    return i18n.exists(key, { ns: 'tests' }) ? t(key) : t('errors.other')
  }
}
