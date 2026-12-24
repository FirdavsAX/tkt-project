import type { ApiModule } from '../../module'
import { jobs } from './jobs'
import { botMessages } from './notifications'
import { routes } from './routes'

export const operationsModule: ApiModule = {
  name: 'operations',
  routes,
  jobs,
  services: { messages: botMessages },
}
