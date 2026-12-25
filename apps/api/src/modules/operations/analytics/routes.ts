import {
  analyticsOverviewSchema,
  analyticsQuerySchema,
  analyticsSalesSchema,
  questionResultsQuerySchema,
  questionResultsSchema,
} from '@exam-prep/contracts/analytics'
import { apiRoute } from '../../../core/route'
import { createRouter } from '../../../module'
import { readOverview } from './overview'
import { listQuestionResults } from './questions'
import { readSales } from './sales'

/** Read only. It counts the rows of every module, so nothing is stored twice. */
export const analyticsRoutes = createRouter()

analyticsRoutes.openapi(
  apiRoute(
    { auth: ['methodist', 'admin'] },
    {
      method: 'get',
      path: '/analytics/overview',
      request: { query: analyticsQuerySchema },
      responses: {
        200: {
          description: 'How students learn, without anything about sales',
          content: { 'application/json': { schema: analyticsOverviewSchema } },
        },
      },
    },
  ),
  async (c) =>
    c.json(await readOverview(c.var.db, Number(c.req.valid('query').days), new Date()), 200),
)

analyticsRoutes.openapi(
  apiRoute(
    { auth: ['admin'], checkSession: true },
    {
      method: 'get',
      path: '/analytics/sales',
      request: { query: analyticsQuerySchema },
      responses: {
        200: {
          description: 'Conversion and opened access',
          content: { 'application/json': { schema: analyticsSalesSchema } },
        },
      },
    },
  ),
  async (c) =>
    c.json(await readSales(c.var.db, Number(c.req.valid('query').days), new Date()), 200),
)

analyticsRoutes.openapi(
  apiRoute(
    { auth: ['methodist', 'admin'] },
    {
      method: 'get',
      path: '/analytics/questions',
      request: { query: questionResultsQuerySchema },
      responses: {
        200: {
          description: 'How students answered each question',
          content: { 'application/json': { schema: questionResultsSchema } },
        },
      },
    },
  ),
  async (c) => c.json(await listQuestionResults(c.var.db, c.req.valid('query'), new Date()), 200),
)
