import { errorResponseSchema } from '@exam-prep/contracts/common'
import { expect, test } from 'vitest'
import { app } from './app'

test('health check answers', async () => {
  const response = await app.request('/health')
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ status: 'ok' })
})

test('an unknown path returns the shared error shape', async () => {
  const response = await app.request('/v1/identity/unknown')
  expect(response.status).toBe(404)
  expect(errorResponseSchema.parse(await response.json()).error.code).toBe('not_found')
})
