import { healthResponseSchema } from '@exam-prep/contracts/common'
import { createRoute } from '@hono/zod-openapi'
import { handleError, handleNotFound } from './core/error-handler'
import { coreMiddleware } from './core/request'
import { sessionSecurity } from './core/route'
import { type CoreServices, defaultServices } from './core/services'
import { type ApiModule, createRouter } from './module'
import { modules as allModules } from './modules'

const healthRoute = createRoute({
  method: 'get',
  path: '/health',
  responses: {
    200: {
      description: 'The API is running',
      content: { 'application/json': { schema: healthResponseSchema } },
    },
  },
})

interface AppOptions {
  modules?: ApiModule[]
  /** Wins over the modules' own services. Used by tests. */
  services?: Partial<CoreServices>
}

export function createApp({ modules = allModules, services = {} }: AppOptions = {}) {
  const app = createRouter()
  app.openAPIRegistry.registerComponent('securitySchemes', sessionSecurity, {
    type: 'http',
    scheme: 'bearer',
  })

  // Must not touch the database: a health check would keep it from pausing.
  app.openapi(healthRoute, (c) => c.json({ status: 'ok' as const }, 200))

  const moduleServices = modules.map((module) => module.services)
  app.use('/v1/*', coreMiddleware(Object.assign({}, defaultServices, ...moduleServices, services)))
  for (const module of modules) app.route(`/v1/${module.name}`, module.routes)

  app.notFound(handleNotFound)
  app.onError(handleError)
  return app
}

export const app = createApp()
