import type { ApiModule } from '../../module'
import { accessPolicy } from './access'
import { jobs } from './jobs'
import { routes } from './routes'

export const commerceModule: ApiModule = {
  name: 'commerce',
  routes,
  jobs,
  services: { access: accessPolicy },
}
