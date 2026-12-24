import { createRouter } from '../../module'
import { accessRoutes } from './access/routes'
import { priceRoutes } from './prices/routes'
import { productRoutes } from './products/routes'
import { promoRoutes } from './promo/routes'
import { requestRoutes } from './requests/routes'

export const routes = createRouter()

routes.route('/', productRoutes)
routes.route('/', accessRoutes)
routes.route('/', priceRoutes)
routes.route('/', promoRoutes)
routes.route('/', requestRoutes)
