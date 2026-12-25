import { createRouter } from '../../module'
import { analyticsRoutes } from './analytics/routes'
import { auditLogRoutes } from './audit-log/routes'
import { issueRoutes } from './issues/routes'
import { notificationRoutes } from './notifications/routes'

export const routes = createRouter()
routes.route('/', notificationRoutes)
routes.route('/', issueRoutes)
routes.route('/', auditLogRoutes)
routes.route('/', analyticsRoutes)
