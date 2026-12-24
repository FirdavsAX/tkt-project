import type { ApiModule } from '../../module'
import { jobs } from './jobs'
import { routes } from './routes'

export const operationsModule: ApiModule = { name: 'operations', routes, jobs }
