import { expect, test } from 'vitest'
import { isEndpoint } from './testing'

test.each([
  ['GET', '/v1/catalog/studio/lessons/1', true],
  ['GET', '/v1/catalog/studio/lessons/1/preview?versionId=2', true],
  ['DELETE', '/v1/catalog/studio/lessons/1', false],
  ['GET', '/v1/catalog/modules/1/lessons', false],
  ['GET', '/v1/catalog/studio/lessons/1/unknown', false],
])('%s %s is in openapi.json: %s', (method, path, expected) => {
  expect(isEndpoint(method, path)).toBe(expected)
})
