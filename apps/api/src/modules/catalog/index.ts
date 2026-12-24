import type { ApiModule } from '../../module'
import { jobs } from './jobs'
import { routes } from './routes'

export const catalogModule: ApiModule = { name: 'catalog', routes, jobs }
