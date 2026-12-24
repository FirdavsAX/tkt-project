import type { ApiModule } from '../../module'
import { jobs } from './jobs'
import { routes } from './routes'

export const commerceModule: ApiModule = { name: 'commerce', routes, jobs }
