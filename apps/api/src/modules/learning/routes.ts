import { createRouter } from '../../module'
import { achievementRoutes } from './achievements/routes'
import { flashcardRoutes } from './flashcards/routes'
import { mistakeRoutes } from './mistakes/routes'
import { progressRoutes } from './progress/routes'

export const routes = createRouter()
routes.route('/', flashcardRoutes)
routes.route('/', progressRoutes)
routes.route('/', mistakeRoutes)
routes.route('/', achievementRoutes)
