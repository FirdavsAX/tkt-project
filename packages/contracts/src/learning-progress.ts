import { z } from 'zod'
import { questionOptionSchema, questionTypeSchema } from './question-bank'

/** Codes learning progress adds to the common ones. */
export const progressErrorCodes = [
  /** The lesson now has another video, so the position was not saved. Read the lesson again. */
  'video_changed',
] as const

export type ProgressErrorCode = (typeof progressErrorCodes)[number]

// PostgreSQL returns lower case, so IDs are compared in lower case too.
const id = z.uuid().toLowerCase()

/** Counted from closed attempts at the lesson's tests. The best attempt decides. */
export const masterySchema = z.object({
  /** Rounded down. Null until the first closed attempt. */
  bestPercent: z.int().nullable(),
  /** What the lesson asks for. */
  masteryPercent: z.int(),
  isMastered: z.boolean(),
})
export type Mastery = z.infer<typeof masterySchema>

const progressShape = z.object({
  lessonId: z.uuid(),
  /** Null until the student opens the lesson. */
  startedAt: z.iso.datetime().nullable(),
  /** Set when the student finishes the lesson. A test score never changes it. */
  completedAt: z.iso.datetime().nullable(),
  /** Null when the lesson has no test. */
  mastery: masterySchema.nullable(),
})

export const lessonProgressSchema = progressShape.extend({
  /** Where to continue the current video. Null when it was not watched yet or was replaced. */
  videoSeconds: z.int().nullable(),
})
export type LessonProgress = z.infer<typeof lessonProgressSchema>

export const saveVideoPositionSchema = z.object({
  /** `video.key` of the lesson the student is watching. */
  videoKey: z.string().min(1).max(100),
  seconds: z.int().min(0).max(86_400),
})
export type SaveVideoPosition = z.infer<typeof saveVideoPositionSchema>

export const progressQuerySchema = z.object({ moduleId: id.optional() })

/** Completion and mastery are two separate numbers. Only published lessons count. */
export const progressSchema = z.object({
  modules: z.array(
    z.object({
      moduleId: z.uuid(),
      lessonCount: z.int(),
      completedCount: z.int(),
      /** Lessons that can be mastered, because they have a test. */
      testedCount: z.int(),
      masteredCount: z.int(),
      /** In the order the methodist chose. */
      lessons: z.array(progressShape),
    }),
  ),
})
export type Progress = z.infer<typeof progressSchema>

const lessonStep = { lessonId: z.uuid(), moduleId: z.uuid(), title: z.string() }

export const nextStepSchema = z.discriminatedUnion('type', [
  /** Opened, but not finished. */
  z.object({ type: z.literal('continue_lesson'), ...lessonStep }),
  /** A lesson test below the mastery level that the student may start now. */
  z.object({
    type: z.literal('retake_test'),
    assessmentId: z.uuid(),
    ...lessonStep,
    /** Of the test. */
    title: z.string(),
    bestPercent: z.int(),
    masteryPercent: z.int(),
  }),
  z.object({ type: z.literal('review_cards'), dueCount: z.int() }),
  /** Not opened yet. */
  z.object({ type: z.literal('start_lesson'), ...lessonStep }),
])
export type NextStep = z.infer<typeof nextStepSchema>

/**
 * `Continue Learning` opens the first step. The others are alternatives, at most one of each type.
 * Empty when nothing is left to do. A step is advice and never locks anything.
 */
export const nextStepsSchema = z.object({ steps: z.array(nextStepSchema) })
export type NextSteps = z.infer<typeof nextStepsSchema>

export const mistakeListQuerySchema = z.object({
  moduleId: id.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
})
export type MistakeListQuery = z.infer<typeof mistakeListQuerySchema>

/** A question whose last answer in a closed attempt was wrong. A later right answer removes it. */
export const mistakeSchema = z.object({
  questionId: z.uuid(),
  moduleId: z.uuid(),
  topicId: z.uuid().nullable(),
  /** The attempt with the last wrong answer. */
  attemptId: z.uuid(),
  type: questionTypeSchema,
  /** The question as the student saw it. */
  instruction: z.string().nullable(),
  prompt: z.string(),
  options: z.array(questionOptionSchema),
  selectedOptionKey: z.string(),
  correctOptionKey: z.string(),
  explanation: z.string(),
  /** Wrong answers in all closed attempts. */
  wrongCount: z.int(),
  lastWrongAt: z.iso.datetime(),
})
export type Mistake = z.infer<typeof mistakeSchema>

export const mistakeListSchema = z.object({
  /** All mistakes, also those beyond `limit`. */
  total: z.int(),
  /** The latest first. */
  mistakes: z.array(mistakeSchema),
})
export type MistakeList = z.infer<typeof mistakeListSchema>
