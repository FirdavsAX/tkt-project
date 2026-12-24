import type { ApiModule } from '../../module'
import { jobs } from './jobs'
import { routes } from './routes'

export const assessmentModule: ApiModule = { name: 'assessment', routes, jobs }
