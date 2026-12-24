import type { ApiModule } from '../../module'
import { jobs } from './jobs'
import { routes } from './routes'

export const questionBankModule: ApiModule = { name: 'question-bank', routes, jobs }
