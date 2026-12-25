import { achievementsSchema } from '@exam-prep/contracts/learning-achievements'
import { currentUser } from '../../../core/guards'
import { apiRoute } from '../../../core/route'
import { createRouter } from '../../../module'
import { readAchievements } from './read'

export const achievementRoutes = createRouter()

achievementRoutes.openapi(
  apiRoute(
    { auth: 'user' },
    {
      method: 'get',
      path: '/achievements',
      responses: {
        200: {
          description: "The user's own streak and badges",
          content: { 'application/json': { schema: achievementsSchema } },
        },
      },
    },
  ),
  async (c) => c.json(await readAchievements(c.var.db, currentUser(c).id, new Date()), 200),
)
