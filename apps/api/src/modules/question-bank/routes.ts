import { createRouter } from '../../module'
import { bulkRoutes } from './api/bulk'
import { libraryRoutes } from './api/library'
import { questionRoutes } from './api/questions'
import { importRoutes } from './import/routes'

export const routes = createRouter()
routes.route('/', questionRoutes)
routes.route('/', bulkRoutes)
routes.route('/', libraryRoutes)
routes.route('/', importRoutes)
