import {
  changeNotificationSettingsSchema,
  notificationSettingsSchema,
} from '@exam-prep/contracts/notifications'
import { currentUser } from '../../../core/guards'
import { apiRoute } from '../../../core/route'
import { createRouter } from '../../../module'
import { readSettings, saveSettings } from '.'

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
  async (c) => c.json(await readSettings(c.var.db, currentUser(c).id), 200),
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
          content: { 'application/json': { schema: changeNotificationSettingsSchema } },
        },
      },
      responses: settingsResponse,
    },
  ),
  async (c) => {
    const userId = currentUser(c).id
    await saveSettings(c.var.db, userId, c.req.valid('json'))
    return c.json(await readSettings(c.var.db, userId), 200)
  },
)
