import { z } from 'zod'

export const issueStatuses = ['new', 'in_progress', 'resolved', 'rejected'] as const
export const issueStatusSchema = z.enum(issueStatuses)
export type IssueStatus = z.infer<typeof issueStatusSchema>

/** The status changed meanwhile, or this change is not allowed from the current one. */
export const issueStatusConflict = 'issue_status_conflict'

export const issueMessageMaxLength = 2000

/** Exactly the version the student was looking at. */
export const issueTargetSchema = z.object({
  type: z.enum(['lesson', 'question']),
  versionId: z.uuid(),
})
export type IssueTarget = z.infer<typeof issueTargetSchema>

export const createIssueSchema = z.object({
  target: issueTargetSchema,
  message: z.string().trim().min(1).max(issueMessageMaxLength),
})

export const createdIssueSchema = z.object({ id: z.uuid() })

export const issueSchema = z.object({
  id: z.uuid(),
  target: issueTargetSchema.extend({
    /** The lesson or question itself. */
    contentId: z.uuid(),
    versionNumber: z.int(),
    /** The lesson's title or the question's text in that version. */
    title: z.string(),
  }),
  message: z.string(),
  status: issueStatusSchema,
  reporterId: z.uuid(),
  handledBy: z.uuid().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type Issue = z.infer<typeof issueSchema>

export const issueListQuerySchema = z.object({
  status: issueStatusSchema.optional(),
  /** `nextCursor` of the previous page. */
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

/** Newest first. */
export const issueListSchema = z.object({
  items: z.array(issueSchema),
  nextCursor: z.uuid().nullable(),
})

export const updateIssueSchema = z.object({ status: issueStatusSchema })
