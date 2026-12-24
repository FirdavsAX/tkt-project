import { errorResponseSchema } from '@exam-prep/contracts/common'
import { createRoute } from '@hono/zod-openapi'
import { expect, test } from 'vitest'
import { app, createApp } from './app'
import { apiRoute } from './core/route'
import { createRouter } from './module'

/** Module endpoints without access rules in the OpenAPI file, so not defined with `apiRoute`. */
function unguardedRoutes(target: ReturnType<typeof createApp>) {
  const document = target.getOpenAPI31Document({
    openapi: '3.1.0',
    info: { title: 'Test', version: '1' },
  })
  const guarded = new Set(
    Object.entries(document.paths ?? {}).flatMap(([path, operations]) =>
      Object.entries(operations)
        .filter(([, operation]) => operation.security !== undefined)
        .map(([method]) => `${method.toUpperCase()} ${path.replaceAll(/\{(.+?)\}/g, ':$1')}`),
    ),
  )
  const found = target.routes
    .filter((route) => route.path.startsWith('/v1/') && route.path !== '/v1/*')
    .map((route) => `${route.method} ${route.path}`)
  return [...new Set(found)].filter((route) => !guarded.has(route))
}

test('health check answers', async () => {
  const response = await app.request('/health')
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ status: 'ok' })
})

test('an unknown path returns the shared error shape', async () => {
  const response = await app.request('/unknown')
  expect(response.status).toBe(404)
  expect(errorResponseSchema.parse(await response.json()).error.code).toBe('not_found')
})

test('every module endpoint declares who may call it', () => {
  expect(unguardedRoutes(app)).toEqual([])
})

test('an endpoint without access rules is detected', () => {
  const responses = { 204: { description: 'Done' } }
  const routes = createRouter()
  routes.openapi(apiRoute({ auth: 'user' }, { method: 'get', path: '/{id}', responses }), (c) =>
    c.body(null, 204),
  )
  routes.openapi(createRoute({ method: 'get', path: '/open', responses }), (c) => c.body(null, 204))
  routes.post('/plain', (c) => c.body(null, 204))
  const target = createApp({ modules: [{ name: 'sample', routes, jobs: [] }] })
  expect(unguardedRoutes(target)).toEqual(['GET /v1/sample/open', 'POST /v1/sample/plain'])
})
