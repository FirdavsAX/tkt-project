import { createRouter } from '../../module'
import { accessRoutes } from './access/routes'
import { productRoutes } from './products/routes'

export const routes = createRouter()

routes.route('/', productRoutes)
routes.route('/', accessRoutes)
