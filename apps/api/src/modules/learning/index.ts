import type { ApiModule } from '../../module'
import { jobs } from './jobs'
import { routes } from './routes'

export const learningModule: ApiModule = { name: 'learning', routes, jobs }
