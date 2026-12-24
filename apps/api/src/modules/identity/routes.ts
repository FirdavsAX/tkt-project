import { createRouter } from '../../module'
import { accountRoutes } from './routes/account'
import { signInRoutes } from './routes/sign-in'
import { userRoutes } from './routes/users'

export const routes = createRouter()

routes.route('/', signInRoutes)
routes.route('/', accountRoutes)
routes.route('/', userRoutes)
