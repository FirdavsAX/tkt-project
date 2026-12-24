import { createRouter } from '../../module'
import { authoringRoutes } from './authoring/routes'

export const routes = createRouter()
routes.route('/', authoringRoutes)
