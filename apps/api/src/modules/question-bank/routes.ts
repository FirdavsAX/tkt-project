import { createRouter } from '../../module'
import { bulkRoutes } from './api/bulk'
import { libraryRoutes } from './api/library'
import { questionRoutes } from './api/questions'

export const routes = createRouter()
routes.route('/', questionRoutes)
routes.route('/', bulkRoutes)
routes.route('/', libraryRoutes)
