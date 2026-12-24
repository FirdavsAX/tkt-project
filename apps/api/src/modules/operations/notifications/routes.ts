import { notificationSettingsSchema } from '@exam-prep/contracts/notifications'
import { currentUser } from '../../../core/guards'
import { apiRoute } from '../../../core/route'
import { createRouter } from '../../../module'
import { getBotAllowed, setBotAllowed } from '.'

const path = '/notification-settings'
const settingsResponse = {
  200: {
    description: "The user's own notification settings",
    content: { 'application/json': { schema: notificationSettingsSchema } },
  },
}

export const notificationRoutes = createRouter()

notificationRoutes.openapi(
  apiRoute({ auth: 'user' }, { method: 'get', path, responses: settingsResponse }),
  async (c) => c.json({ botAllowed: await getBotAllowed(c.var.db, currentUser(c).id) }, 200),
)

notificationRoutes.openapi(
  apiRoute(
    { auth: 'user' },
    {
      method: 'put',
      path,
      request: {
        body: {
          required: true,
          content: { 'application/json': { schema: notificationSettingsSchema } },
        },
      },
      responses: settingsResponse,
    },
  ),
  async (c) => {
    const { botAllowed } = c.req.valid('json')
    await setBotAllowed(c.var.db, currentUser(c).id, botAllowed)
    return c.json({ botAllowed }, 200)
  },
)
