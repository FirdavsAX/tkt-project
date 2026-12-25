import { z } from 'zod'
import { assessmentKindSchema } from './assessment-authoring'
import { questionOptionSchema, questionTypeSchema } from './question-bank'

/** Codes taking a test adds to the common ones. Starting may also give `questions_unavailable`. */
export const attemptErrorCodes = [
  /** `nextAttemptAt` of the test says when the student may start again. */
  'attempt_limit_reached',
  /** Submitted, or its time is over. Nothing of the refused request was saved. */
  'attempt_closed',
  'question_not_in_attempt',
  'option_not_found',
] as const

export type AttemptErrorCode = (typeof attemptErrorCodes)[number]

// PostgreSQL returns lower case, so IDs are compared in lower case too.
const id = z.uuid().toLowerCase()

export const attemptStatusSchema = z.enum(['in_progress', 'submitted', 'expired'])
export type AttemptStatus = z.infer<typeof attemptStatusSchema>

export const studentAssessmentListQuerySchema = z.object({
  moduleId: id,
  kind: assessmentKindSchema.optional(),
  lessonId: id.optional(),
})
export type StudentAssessmentListQuery = z.infer<typeof studentAssessmentListQuerySchema>

/** What a student sees before starting. */
export const studentAssessmentSchema = z.object({
  id: z.uuid(),
  kind: assessmentKindSchema,
  moduleId: z.uuid(),
  lessonId: z.uuid().nullable(),
  title: z.string(),
  description: z.string().nullable(),
  questionCount: z.int(),
  timeLimitMinutes: z.int().nullable(),
  /** The platform's own target: points, a percentage or nothing. Never an official pass mark. */
  passScore: z.int().nullable(),
  passPercent: z.int().nullable(),
  /** At most `attemptLimit` attempts per `attemptWindowHours`. Both null means no limit. */
  attemptLimit: z.int().nullable(),
  attemptWindowHours: z.int().nullable(),
  /** Whether the module is open. Without it the test cannot be started. */
  hasAccess: z.boolean(),
  /** Starting continues this attempt. */
  activeAttemptId: z.uuid().nullable(),
  /** Set while the limit is used up. */
  nextAttemptAt: z.iso.datetime().nullable(),
})
export type StudentAssessment = z.infer<typeof studentAssessmentSchema>

export const studentAssessmentListSchema = z.object({
  assessments: z.array(studentAssessmentSchema),
})

export const attemptParamsSchema = z.object({ attemptId: id })

export const resultSchema = z.object({
  score: z.int(),
  maxScore: z.int(),
  /** Whether the target was reached. Null when the test has none. */
  passed: z.boolean().nullable(),
})

const attemptShape = z.object({
  id: z.uuid(),
  assessmentId: z.uuid(),
  moduleId: z.uuid(),
  kind: assessmentKindSchema,
  /** The title and target the test had when the attempt started. */
  title: z.string(),
  passScore: z.int().nullable(),
  passPercent: z.int().nullable(),
  startedAt: z.iso.datetime(),
  /** The server decides by its own clock. Null means no time limit. */
  deadlineAt: z.iso.datetime().nullable(),
})

export const attemptSummarySchema = attemptShape.extend({
  status: attemptStatusSchema,
  closedAt: z.iso.datetime().nullable(),
  /** Null while the attempt is open. */
  result: resultSchema.nullable(),
})
export type AttemptSummary = z.infer<typeof attemptSummarySchema>

export const attemptListQuerySchema = z.object({
  moduleId: id.optional(),
  assessmentId: id.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
})
export type AttemptListQuery = z.infer<typeof attemptListQuerySchema>

export const attemptListSchema = z.object({
  attempts: z.array(attemptSummarySchema),
  total: z.int(),
})
export type AttemptList = z.infer<typeof attemptListSchema>

const attemptQuestionSchema = z.object({
  /** The question's place in this attempt. Answers name it, not the question. */
  id: z.uuid(),
  questionId: z.uuid(),
  /** Exactly what the student sees. An issue report names it. */
  questionVersionId: z.uuid(),
  type: questionTypeSchema,
  /** Neighbours with the same set share its instruction and options. */
  setId: z.uuid().nullable(),
  instruction: z.string().nullable(),
  prompt: z.string(),
  options: z.array(questionOptionSchema),
  selectedOptionKey: z.string().nullable(),
})

const openAttemptSchema = attemptShape.extend({
  status: z.literal('in_progress'),
  /** For the timer, because the device's clock may be wrong. */
  serverTime: z.iso.datetime(),
  questions: z.array(attemptQuestionSchema),
})

const closedAttemptSchema = attemptShape.extend({
  status: z.enum(['submitted', 'expired']),
  closedAt: z.iso.datetime(),
  result: resultSchema,
  topics: z.array(
    z.object({ topicId: z.uuid(), title: z.string(), score: z.int(), maxScore: z.int() }),
  ),
  questions: z.array(
    attemptQuestionSchema.extend({
      topicId: z.uuid().nullable(),
      /** Null while the student has the same question in another open attempt. */
      review: z
        .object({
          isCorrect: z.boolean(),
          correctOptionKey: z.string(),
          explanation: z.string(),
        })
        .nullable(),
    }),
  ),
})

/** Correct answers exist only in the closed shape. */
export const attemptSchema = z.discriminatedUnion('status', [
  openAttemptSchema,
  closedAttemptSchema,
])
export type Attempt = z.infer<typeof attemptSchema>
export type OpenAttempt = z.infer<typeof openAttemptSchema>
export type ClosedAttempt = z.infer<typeof closedAttemptSchema>

/** Only the answers that changed. All are saved or none. The last request wins. */
export const saveAnswersSchema = z.object({
  answers: z
    .array(
      z.object({
        attemptQuestionId: id,
        optionKey: z.string().min(1).max(5),
      }),
    )
    .min(1)
    .max(500)
    .refine(
      (answers) =>
        new Set(answers.map((answer) => answer.attemptQuestionId)).size === answers.length,
      'Questions must not repeat',
    ),
})
export type SaveAnswers = z.infer<typeof saveAnswersSchema>
