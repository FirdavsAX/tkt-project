import { z } from 'zod'
import { accessGrantSchema } from './commerce-access'

/** The last so many days, up to now. */
export const analyticsPeriods = ['7', '30', '90'] as const
export const analyticsPeriodSchema = z.enum(analyticsPeriods)

export const analyticsQuerySchema = z.object({ days: analyticsPeriodSchema.default('30') })

/** Percentages are rounded down, so unfinished work never reads as 100%. Null when `total` is 0. */
export const shareSchema = z.object({
  count: z.int(),
  total: z.int(),
  percent: z.int().nullable(),
})
export type Share = z.infer<typeof shareSchema>

const testResultsSchema = z.object({
  /** Attempts closed in the period. */
  finished: z.int(),
  averagePercent: z.int().nullable(),
  /** Of the attempts at a test with a target. */
  passed: shareSchema,
})

const moduleActivitySchema = z.object({
  moduleId: z.uuid(),
  title: z.string(),
  activeStudents: z.int(),
  lessonsCompleted: z.int(),
  testsFinished: z.int(),
  averagePercent: z.int().nullable(),
})
export type ModuleActivity = z.infer<typeof moduleActivitySchema>

/** Staff accounts are left out of every number. */
export const analyticsOverviewSchema = z.object({
  /** Of the students who joined in the period: finished a lesson or a test since. */
  activation: shareSchema,
  /** Of the lessons students opened for the first time in the period: finished since. */
  lessonCompletion: shareSchema,
  tests: z.object({ practice: testResultsSchema, mock: testResultsSchema }),
  /** Of the students active in the period before this one: active in this one too. */
  retention: shareSchema,
  /** Every module, in the course's order. */
  modules: z.array(moduleActivitySchema),
})
export type AnalyticsOverview = z.infer<typeof analyticsOverviewSchema>

/** For admins only. Revoked access does not count. */
export const analyticsSalesSchema = z.object({
  /** Of the students who joined in the period: have access they paid for. */
  conversion: shareSchema,
  /** Access opened in the period, one entry for every source. */
  grants: z.array(z.object({ source: accessGrantSchema.shape.source, count: z.int() })),
})
export type AnalyticsSales = z.infer<typeof analyticsSalesSchema>

export const questionResultSorts = ['correct', 'skipped', 'asked'] as const

export const questionResultsQuerySchema = analyticsQuerySchema.extend({
  moduleId: z.uuid().optional(),
  sort: z.enum(questionResultSorts).default('correct'),
  direction: z.enum(['asc', 'desc']).default('asc'),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
})
export type QuestionResultsQuery = z.infer<typeof questionResultsQuerySchema>

/** Answers to the published version only, so a corrected question starts from zero. */
export const questionResultSchema = z.object({
  questionId: z.uuid(),
  prompt: z.string(),
  moduleTitle: z.string(),
  /** How many closed attempts had it. */
  asked: z.int(),
  /** A question left without an answer is not correct. */
  correctPercent: z.int(),
  skippedPercent: z.int(),
})
export type QuestionResult = z.infer<typeof questionResultSchema>

export const questionResultsSchema = z.object({
  /** All questions, also those beyond `limit`. */
  total: z.int(),
  questions: z.array(questionResultSchema),
})
export type QuestionResults = z.infer<typeof questionResultsSchema>
