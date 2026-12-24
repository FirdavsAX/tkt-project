import type { ApiModule } from '../../module'
import { jobs } from './jobs'
import { routes } from './routes'
import { authenticate } from './sessions'

export const identityModule: ApiModule = {
  name: 'identity',
  routes,
  jobs,
  services: { authenticate },
}
