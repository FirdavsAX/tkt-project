import { ApiError, type ApiRequest, useApi } from '@exam-prep/app-core'
import {
  type Assessment,
  type AssessmentContent,
  type AssessmentKind,
  assessmentCheckSchema,
  assessmentDefaultsSchema,
  assessmentListSchema,
  assessmentPreviewSchema,
  assessmentSchema,
  type CreateAssessment,
  publishAssessmentResultSchema,
} from '@exam-prep/contracts/assessment-authoring'
import {
  courseListSchema,
  studioLessonListSchema,
  topicListSchema,
} from '@exam-prep/contracts/catalog'
import {
  collectionListSchema,
  type Question,
  questionDetailSchema,
  questionListSchema,
  questionSetSchema,
  tagListSchema,
} from '@exam-prep/contracts/question-bank'
import { useToast } from '@exam-prep/ui/components'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import type { ChosenQuestion } from './form'

const root = '/v1/assessment/studio/assessments'
const bank = '/v1/question-bank'

export const keys = {
  all: ['assessments'] as const,
  lists: ['assessments', 'list'] as const,
  one: (id: string) => ['assessments', 'one', id] as const,
  check: (id: string) => ['assessments', 'check', id] as const,
  preview: (id: string) => ['assessments', 'preview', id] as const,
}

/** Leaves out empty filters. */
function queryString(values: Record<string, string | number>) {
  const params = new URLSearchParams()
  for (const [name, value] of Object.entries(values)) {
    if (value !== '') params.set(name, String(value))
  }
  return params.toString()
}

// Reading

export function useModules() {
  const api = useApi()
  return useQuery({
    queryKey: ['courses'],
    queryFn: ({ signal }) => api(courseListSchema, '/v1/catalog/courses', { signal }),
    select: ({ courses }) =>
      courses.flatMap((course) =>
        course.modules.map(({ id, title }) => ({ id, title, courseTitle: course.title })),
      ),
  })
}

export function useTopics(moduleId: string) {
  const api = useApi()
  return useQuery({
    queryKey: ['studio-topics', moduleId],
    queryFn: ({ signal }) =>
      api(topicListSchema, `/v1/catalog/studio/modules/${moduleId}/topics`, { signal }),
    select: ({ topics }) => topics,
  })
}

export function useLessons(moduleId: string) {
  const api = useApi()
  return useQuery({
    queryKey: ['studio-lessons', moduleId],
    queryFn: ({ signal }) =>
      api(studioLessonListSchema, `/v1/catalog/studio/modules/${moduleId}/lessons`, { signal }),
    select: ({ lessons }) => lessons,
  })
}

export type ListFilters = { moduleId: string; kind: string; status: string }

export function useAssessments(filters: ListFilters) {
  const api = useApi()
  return useQuery({
    queryKey: [...keys.lists, filters],
    queryFn: ({ signal }) =>
      api(assessmentListSchema, `${root}?${queryString(filters)}`, { signal }),
    select: ({ assessments }) => assessments,
    enabled: filters.moduleId !== '',
  })
}

/**
 * Loaded once per visit. The form starts from this answer, so a reload in the background must not
 * change what the form is compared with.
 */
export function useAssessment(id: string) {
  const api = useApi()
  return useQuery({
    queryKey: keys.one(id),
    queryFn: ({ signal }) => api(assessmentSchema, `${root}/${id}`, { signal }),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
  })
}

export function useCheck(id: string) {
  const api = useApi()
  return useQuery({
    queryKey: keys.check(id),
    queryFn: ({ signal }) => api(assessmentCheckSchema, `${root}/${id}/check`, { signal }),
  })
}

/** A blueprint draws anew on every request, so only the person asks for another draw. */
export function usePreview(id: string) {
  const api = useApi()
  return useQuery({
    queryKey: keys.preview(id),
    queryFn: ({ signal }) => api(assessmentPreviewSchema, `${root}/${id}/preview`, { signal }),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
  })
}

export const questionsPerPage = 50

export type QuestionFilters = {
  moduleId: string
  search: string
  topicId: string
  difficulty: string
  type: string
  collectionId: string
  tagId: string
  status: string
}

export function useQuestions(filters: QuestionFilters, page: number) {
  const api = useApi()
  const query = queryString({
    ...filters,
    limit: questionsPerPage,
    offset: page * questionsPerPage,
  })
  return useQuery({
    queryKey: ['question-bank', 'pick', query],
    queryFn: ({ signal }) => api(questionListSchema, `${bank}/questions?${query}`, { signal }),
    placeholderData: keepPreviousData,
  })
}

export function useCollections() {
  const api = useApi()
  return useQuery({
    queryKey: ['question-bank', 'collections'],
    queryFn: ({ signal }) => api(collectionListSchema, `${bank}/collections`, { signal }),
    select: ({ items }) => items,
  })
}

export function useTags() {
  const api = useApi()
  return useQuery({
    queryKey: ['question-bank', 'tags'],
    queryFn: ({ signal }) => api(tagListSchema, `${bank}/tags`, { signal }),
    select: ({ items }) => items,
  })
}

/** Students get the published version, so its topic and difficulty count, not the draft's. */
async function toChosen(api: ApiRequest, question: Question): Promise<ChosenQuestion> {
  const { id, setId, status, publishedVersionId, current } = question
  let version = current
  if (publishedVersionId && publishedVersionId !== current.id) {
    const { versions } = await api(questionDetailSchema, `${bank}/questions/${id}`)
    version = versions.find((one) => one.id === publishedVersionId) ?? current
  }
  const { prompt, topicId, difficulty } = version
  return { id, setId, status, prompt, topicId, difficulty }
}

/** What the test receives for the picked questions: each matching set comes whole. */
export async function resolvePicked(api: ApiRequest, picked: Question[]) {
  const groups = await Promise.all(
    picked.map(async (question) => {
      if (!question.setId) return [question]
      return (await api(questionSetSchema, `${bank}/sets/${question.setId}`)).questions
    }),
  )
  return Promise.all(groups.flat().map((question) => toChosen(api, question)))
}

// Changing

export async function createAssessment(
  api: ApiRequest,
  input: { moduleId: string; kind: AssessmentKind; title: string },
  idempotencyKey: string,
): Promise<Assessment> {
  const defaults = await api(assessmentDefaultsSchema, '/v1/assessment/studio/assessment-defaults')
  const settings = defaults[input.kind]
  const body: CreateAssessment = {
    moduleId: input.moduleId,
    kind: input.kind,
    lessonId: null,
    content: {
      ...settings,
      questionCount: settings.questionCount ?? 1,
      title: input.title,
      description: null,
      questionIds: [],
      blueprint: [],
    },
  }
  return api(assessmentSchema, root, {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
    body,
  })
}

export const saveDraft = (api: ApiRequest, id: string, content: AssessmentContent) =>
  api(assessmentSchema, `${root}/${id}/draft`, { method: 'PUT', body: content })

export const moveToLesson = (api: ApiRequest, id: string, lessonId: string | null) =>
  api(z.undefined(), `${root}/${id}`, { method: 'PATCH', body: { lessonId } })

export const publishAssessment = (api: ApiRequest, id: string) =>
  api(publishAssessmentResultSchema, `${root}/${id}/publish`, { method: 'POST' })

export const archiveAssessment = (api: ApiRequest, id: string) =>
  api(z.undefined(), `${root}/${id}/archive`, { method: 'POST' })

/** The server's reason in the person's language, or general advice for an unknown one. */
export function useFailureText() {
  const { t } = useTranslation('assessments')
  return (error: unknown) =>
    t([`failures.${error instanceof ApiError ? error.code : 'other'}`, 'failures.other'])
}

export function useFailureToast() {
  const toast = useToast()
  const textOf = useFailureText()
  return (error: unknown) => toast(textOf(error), 'danger')
}
