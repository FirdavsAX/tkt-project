import { createRouter } from '../../module'
import { attemptRoutes } from './attempts/routes'
import { authoringRoutes } from './authoring/routes'

export const routes = createRouter()
routes.route('/', authoringRoutes)
routes.route('/', attemptRoutes)
