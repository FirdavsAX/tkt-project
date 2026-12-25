import { mistakeListQuerySchema, mistakeListSchema } from '@exam-prep/contracts/learning-progress'
import { currentUser } from '../../../core/guards'
import { apiRoute } from '../../../core/route'
import { createRouter } from '../../../module'
import { listMistakes } from '.'

export const mistakeRoutes = createRouter()

mistakeRoutes.openapi(
  apiRoute(
    { auth: 'user' },
    {
      method: 'get',
      path: '/mistakes',
      description: 'A question leaves the list once a later test has the right answer to it',
      request: { query: mistakeListQuerySchema },
      responses: {
        200: {
          description: 'Questions to work on, from open modules',
          content: { 'application/json': { schema: mistakeListSchema } },
        },
      },
    },
  ),
  async (c) => {
    const { db, services } = c.var
    const userId = currentUser(c).id
    const open = await services.access.openModuleIds(db, userId)
    return c.json(await listMistakes(db, userId, open, c.req.valid('query')), 200)
  },
)
