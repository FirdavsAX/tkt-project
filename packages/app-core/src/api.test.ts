import { afterEach, expect, test, vi } from 'vitest'
import { z } from 'zod'
import { createApi } from './api'

afterEach(() => vi.unstubAllGlobals())

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
const refused = () => json(401, { error: { code: 'unauthorized', message: 'No' } })
const schema = z.object({ id: z.string() })

/** A server that accepts only the newest token. */
function setup({ refresh }: { refresh: () => Promise<boolean> }) {
  let token = 'old'
  let valid = 'new'
  const onSignedOut = vi.fn()
  const refreshSpy = vi.fn(async () => {
    const ok = await refresh()
    if (ok) token = valid
    return ok
  })
  const fetchSpy = vi.fn(async (_path: string, init: RequestInit) =>
    new Headers(init.headers).get('Authorization') === `Bearer ${valid}`
      ? json(200, { id: 'a' })
      : refused(),
  )
  vi.stubGlobal('fetch', fetchSpy)
  return {
    api: createApi({ accessToken: () => token, refresh: refreshSpy, onSignedOut }),
    refresh: refreshSpy,
    fetch: fetchSpy,
    onSignedOut,
    expire: () => {
      valid = 'newer'
    },
  }
}

test('requests that expire together share one refresh and then succeed', async () => {
  const { api, refresh, onSignedOut } = setup({ refresh: async () => true })
  const answers = await Promise.all([api(schema, '/v1/a'), api(schema, '/v1/b')])
  expect(answers).toEqual([{ id: 'a' }, { id: 'a' }])
  expect(refresh).toHaveBeenCalledTimes(1)
  expect(onSignedOut).not.toHaveBeenCalled()
})

test('a later expiry refreshes again', async () => {
  const { api, refresh, expire } = setup({ refresh: async () => true })
  await api(schema, '/v1/a')
  expire()
  await api(schema, '/v1/a')
  expect(refresh).toHaveBeenCalledTimes(2)
})

test('signs out when the session is over', async () => {
  const { api, onSignedOut } = setup({ refresh: async () => false })
  await expect(api(schema, '/v1/a')).rejects.toMatchObject({ code: 'unauthorized', status: 401 })
  expect(onSignedOut).toHaveBeenCalledTimes(1)
})

test('stays signed in when the refresh could not reach the server', async () => {
  const { api, onSignedOut } = setup({ refresh: () => Promise.reject(new Error('offline')) })
  await expect(api(schema, '/v1/a')).rejects.toThrow('offline')
  expect(onSignedOut).not.toHaveBeenCalled()
})

const plainApi = () =>
  createApi({ accessToken: () => null, refresh: async () => false, onSignedOut: () => {} })

test('sends JSON and accepts an empty answer', async () => {
  const fetchSpy = vi.fn(async (_path: string, _init: RequestInit) => {
    return new Response(null, { status: 204 })
  })
  vi.stubGlobal('fetch', fetchSpy)
  await plainApi()(z.undefined(), '/v1/a', { method: 'POST', body: { x: 1 } })
  expect(fetchSpy.mock.calls[0]?.[1]).toMatchObject({ method: 'POST', body: '{"x":1}' })
})

test('sends a file as it is with its own type', async () => {
  const fetchSpy = vi.fn(async (_path: string, _init: RequestInit) => json(201, { id: 'a' }))
  vi.stubGlobal('fetch', fetchSpy)
  const body = new Blob(['x'], { type: 'application/pdf' })
  await plainApi()(schema, '/v1/a', { method: 'POST', body })
  const init = fetchSpy.mock.calls[0]?.[1]
  expect(init?.body).toBe(body)
  expect(new Headers(init?.headers).get('Content-Type')).toBe('application/pdf')
})

test.each([
  ['an answer that breaks the contract', () => json(200, { id: 1 }), 'invalid_response', 200],
  [
    'an error that is not JSON',
    () => new Response('<html>', { status: 502 }),
    'invalid_response',
    502,
  ],
])('reports %s', async (_name, answer, code, status) => {
  vi.stubGlobal('fetch', async () => answer())
  await expect(plainApi()(schema, '/v1/a')).rejects.toMatchObject({ code, status })
})

test('tells a lost connection from a cancelled request', async () => {
  vi.stubGlobal('fetch', async (_path: string, init: RequestInit) => {
    init.signal?.throwIfAborted()
    throw new TypeError('Failed to fetch')
  })
  await expect(plainApi()(schema, '/v1/a')).rejects.toMatchObject({ code: 'network', status: null })
  await expect(plainApi()(schema, '/v1/a', { signal: AbortSignal.abort() })).rejects.toHaveProperty(
    'name',
    'AbortError',
  )
})
