import { z } from 'zod'
import { difficultySchema, questionOptionSchema, questionTypeSchema } from './question-bank'

/** Codes test authoring adds to the common ones. */
export const assessmentAuthoringErrorCodes = [
  'module_not_found',
  'lesson_not_in_module',
  'topic_not_in_module',
  'question_not_in_module',
  /** Only a mock draws its questions by a blueprint. */
  'blueprint_not_allowed',
  /** There is no draft and the test is already published. */
  'nothing_to_publish',
  /** The saved questions cannot fill the test now. The check says why. */
  'questions_unavailable',
] as const

export type AssessmentAuthoringErrorCode = (typeof assessmentAuthoringErrorCodes)[number]

// PostgreSQL returns lower case, so IDs are compared in lower case too.
const id = z.uuid().toLowerCase()
const unique = (values: string[]) => new Set(values).size === values.length

export const assessmentKindSchema = z.enum(['practice', 'mock'])
export type AssessmentKind = z.infer<typeof assessmentKindSchema>

export const assessmentStatusSchema = z.enum(['draft', 'published', 'archived'])

export const blueprintRuleSchema = z.object({
  topicId: id,
  difficulty: difficultySchema,
  questionCount: z.int().min(1).max(500),
})
export type BlueprintRule = z.infer<typeof blueprintRuleSchema>

const settingsSchema = z.object({
  /** How many questions the student gets. */
  questionCount: z.int().min(1).max(500),
  timeLimitMinutes: z.int().min(1).max(1440).nullable(),
  /** The target is a number of points, a percentage or nothing, never both. */
  passScore: z.int().min(1).nullable(),
  passPercent: z.int().min(1).max(100).nullable(),
  /** At most `attemptLimit` attempts per `attemptWindowHours`. Both null means no limit. */
  attemptLimit: z.int().min(1).max(1000).nullable(),
  attemptWindowHours: z.int().min(1).max(8760).nullable(),
})

const versionShape = settingsSchema.extend({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().min(1).max(5000).nullable(),
})

type Settings = z.infer<typeof settingsSchema>

const oneTarget = (value: Settings) => value.passScore === null || value.passPercent === null
const reachableTarget = (value: Settings) =>
  value.passScore === null || value.passScore <= value.questionCount
const wholeLimit = (value: Settings) =>
  (value.attemptLimit === null) === (value.attemptWindowHours === null)

export const assessmentContentSchema = versionShape
  .extend({
    /**
     * The questions of the test, or the pool a blueprint draws from, in order. Naming one question
     * of a matching set adds the whole set in its place.
     */
    questionIds: z.array(id).max(1000).refine(unique, 'IDs must not repeat'),
    /** Empty means that every question is used, in the order given. */
    blueprint: z
      .array(blueprintRuleSchema)
      .max(300)
      .refine(
        (rules) => unique(rules.map((rule) => `${rule.topicId} ${rule.difficulty}`)),
        'A topic and difficulty must not repeat',
      ),
  })
  .refine(oneTarget, { message: 'Set points or a percentage, not both', path: ['passPercent'] })
  .refine(reachableTarget, { message: 'The target is above the maximum', path: ['passScore'] })
  .refine(wholeLimit, { message: 'Set the limit with its hours', path: ['attemptWindowHours'] })
export type AssessmentContent = z.infer<typeof assessmentContentSchema>

export const createAssessmentSchema = z.object({
  moduleId: id,
  kind: assessmentKindSchema,
  lessonId: id.nullable(),
  content: assessmentContentSchema,
})
export type CreateAssessment = z.infer<typeof createAssessmentSchema>

export const updateAssessmentSchema = z.object({ lessonId: id.nullable() })

export const assessmentParamsSchema = z.object({ assessmentId: id })

export const assessmentListQuerySchema = z.object({
  moduleId: id,
  kind: assessmentKindSchema.optional(),
  lessonId: id.optional(),
  status: assessmentStatusSchema.optional(),
})
export type AssessmentListQuery = z.infer<typeof assessmentListQuerySchema>

/** What Studio fills in for a new test. Null means that the methodist decides. */
const kindDefaultsSchema = settingsSchema.extend({
  questionCount: settingsSchema.shape.questionCount.nullable(),
})
export const assessmentDefaultsSchema = z.object({
  practice: kindDefaultsSchema,
  mock: kindDefaultsSchema,
})
export type AssessmentDefaults = z.infer<typeof assessmentDefaultsSchema>

const assessmentShape = z.object({
  id: z.uuid(),
  kind: assessmentKindSchema,
  moduleId: z.uuid(),
  lessonId: z.uuid().nullable(),
  status: assessmentStatusSchema,
})

export const assessmentListSchema = z.object({
  assessments: z.array(
    assessmentShape.extend({
      /** From the draft when there is one, otherwise from the published version. */
      title: z.string(),
      questionCount: z.int(),
      hasDraft: z.boolean(),
      updatedAt: z.iso.datetime(),
    }),
  ),
})
export type AssessmentList = z.infer<typeof assessmentListSchema>

const assessmentVersionSchema = versionShape.extend({
  id: z.uuid(),
  versionNumber: z.int(),
  /** In order. The text is the published one, or the newest while nothing is published. */
  questions: z.array(
    z.object({
      id: z.uuid(),
      setId: z.uuid().nullable(),
      status: assessmentStatusSchema,
      prompt: z.string(),
      topicId: z.uuid().nullable(),
      difficulty: difficultySchema.nullable(),
    }),
  ),
  blueprint: z.array(blueprintRuleSchema),
})
export type AssessmentVersion = z.infer<typeof assessmentVersionSchema>

export const assessmentSchema = assessmentShape.extend({
  /** Saved changes that students do not see yet. */
  draft: assessmentVersionSchema.nullable(),
  /** The last published version. Students see it only while `status` is `published`. */
  published: assessmentVersionSchema.nullable(),
  /** Every published version, newest first. */
  history: z.array(
    z.object({
      id: z.uuid(),
      versionNumber: z.int(),
      title: z.string(),
      publishedAt: z.iso.datetime(),
    }),
  ),
})
export type Assessment = z.infer<typeof assessmentSchema>

const questionIds = z.array(z.uuid())

/** Each one stops publishing. */
export const assessmentProblemSchema = z.discriminatedUnion('code', [
  z.object({ code: z.literal('question_not_published'), questionIds }),
  z.object({ code: z.literal('question_not_in_module'), questionIds }),
  /** Published questions of a chosen matching set that the test lacks. Saving again adds them. */
  z.object({ code: z.literal('set_incomplete'), questionIds }),
  z.object({ code: z.literal('time_limit_missing') }),
  /** Without a blueprint the number of chosen questions must equal `questionCount`. */
  z.object({
    code: z.literal('question_count_mismatch'),
    required: z.int(),
    actual: z.int(),
  }),
  z.object({ code: z.literal('blueprint_sum_mismatch'), required: z.int(), actual: z.int() }),
  z.object({
    code: z.literal('blueprint_short'),
    topicId: z.uuid(),
    difficulty: difficultySchema,
    required: z.int(),
    available: z.int(),
  }),
  /** There are enough questions, but no choice of whole matching sets gives these numbers. */
  z.object({ code: z.literal('blueprint_splits_set') }),
])
export type AssessmentProblem = z.infer<typeof assessmentProblemSchema>

/** Shown to the methodist. They do not stop publishing. */
export const assessmentWarningSchema = z.discriminatedUnion('code', [
  /** The pool is so small that most attempts repeat the same questions. */
  z.object({ code: z.literal('pool_small'), recommended: z.int(), available: z.int() }),
])
export type AssessmentWarning = z.infer<typeof assessmentWarningSchema>

export const assessmentCheckSchema = z.object({
  problems: z.array(assessmentProblemSchema),
  warnings: z.array(assessmentWarningSchema),
  /** Usable questions in the pool by topic and difficulty, for the blueprint table. */
  pool: z.array(z.object({ topicId: z.uuid(), difficulty: difficultySchema, available: z.int() })),
})
export type AssessmentCheck = z.infer<typeof assessmentCheckSchema>

/** With problems nothing is published. */
export const publishAssessmentResultSchema = assessmentCheckSchema.extend({
  published: z.boolean(),
})
export type PublishAssessmentResult = z.infer<typeof publishAssessmentResultSchema>

/** One possible attempt, without correct answers. A blueprint draws again on every request. */
export const assessmentPreviewSchema = versionShape.extend({
  questions: z.array(
    z.object({
      questionId: z.uuid(),
      questionVersionId: z.uuid(),
      type: questionTypeSchema,
      setId: z.uuid().nullable(),
      instruction: z.string().nullable(),
      prompt: z.string(),
      options: z.array(questionOptionSchema),
    }),
  ),
})
export type AssessmentPreview = z.infer<typeof assessmentPreviewSchema>
