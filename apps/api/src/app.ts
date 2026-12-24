import { healthResponseSchema } from '@exam-prep/contracts/common'
import { createRoute } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'
import { createRouter } from './module'
import { modules } from './modules'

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

export const app = createRouter()

// Must not touch the database: a health check would keep it from pausing.
app.openapi(healthRoute, (c) => c.json({ status: 'ok' as const }, 200))

for (const module of modules) app.route(`/v1/${module.name}`, module.routes)

app.notFound((c) => c.json({ error: { code: 'not_found', message: 'Not found' } }, 404))

app.onError((error, c) => {
  if (error instanceof HTTPException) {
    return c.json({ error: { code: 'request_failed', message: error.message } }, error.status)
  }
  console.error(error)
  return c.json({ error: { code: 'internal_error', message: 'Internal error' } }, 500)
})
