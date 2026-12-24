import { createRouter } from '../../module'
import { flashcardRoutes } from './flashcards/routes'

export const routes = createRouter()
routes.route('/', flashcardRoutes)
