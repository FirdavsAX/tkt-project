import { idempotencyHeadersSchema } from '@exam-prep/contracts/common'
import {
  createdIssueSchema,
  createIssueSchema,
  issueListQuerySchema,
  issueListSchema,
  issueSchema,
  issueStatusConflict,
  updateIssueSchema,
} from '@exam-prep/contracts/issues'
import { z } from '@hono/zod-openapi'
import { AppError, notFound } from '../../../core/errors'
import { currentUser } from '../../../core/guards'
import { runOnce } from '../../../core/idempotency'
import { apiRoute } from '../../../core/route'
import { createRouter } from '../../../module'
import { changeIssueStatus, createIssue, findIssue, isPublished, listIssues } from './data'

const staff = ['methodist', 'admin'] as const

export const issueRoutes = createRouter()

issueRoutes.openapi(
  apiRoute(
    { auth: 'user', strictLimit: true },
    {
      method: 'post',
      path: '/issues',
      request: {
        headers: idempotencyHeadersSchema,
        body: { required: true, content: { 'application/json': { schema: createIssueSchema } } },
      },
      responses: {
        201: {
          description: 'The report was saved',
          content: { 'application/json': { schema: createdIssueSchema } },
        },
      },
    },
  ),
  async (c) => {
    const issue = c.req.valid('json')
    const result = await runOnce(c, 'operations.report_issue', async (tx) => {
      if (!(await isPublished(tx, issue.target))) throw notFound()
      const body = await createIssue(tx, { userId: currentUser(c).id, ...issue })
      return { status: 201, body }
    })
    return c.json(result.body, result.status)
  },
)

issueRoutes.openapi(
  apiRoute(
    { auth: staff },
    {
      method: 'get',
      path: '/issues',
      request: { query: issueListQuerySchema },
      responses: {
        200: {
          description: 'Reports, newest first',
          content: { 'application/json': { schema: issueListSchema } },
        },
      },
    },
  ),
  async (c) => c.json(await listIssues(c.var.db, c.req.valid('query')), 200),
)

issueRoutes.openapi(
  apiRoute(
    { auth: staff, checkSession: true },
    {
      method: 'patch',
      path: '/issues/{id}',
      request: {
        params: z.object({ id: z.uuid() }),
        body: { required: true, content: { 'application/json': { schema: updateIssueSchema } } },
      },
      responses: {
        200: {
          description: 'The report with its new status',
          content: { 'application/json': { schema: issueSchema } },
        },
      },
    },
  ),
  async (c) => {
    const { id } = c.req.valid('param')
    const { status } = c.req.valid('json')
    const changed = await changeIssueStatus(c.var.db, { id, status, handledBy: currentUser(c).id })
    const issue = await findIssue(c.var.db, id)
    if (!issue) throw notFound()
    // A repeated request finds the status already set, which is not a conflict.
    if (!changed && issue.status !== status) {
      throw new AppError(409, issueStatusConflict, `Not allowed from "${issue.status}"`)
    }
    return c.json(issue, 200)
  },
)
