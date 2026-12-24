import { createRouter } from '../../module'
import { studentRoutes } from './student-routes'
import { studioRoutes } from './studio-routes'

export const routes = createRouter()
routes.route('/', studentRoutes)
routes.route('/studio', studioRoutes)
