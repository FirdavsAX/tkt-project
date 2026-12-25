import { errorResponseSchema } from '@exam-prep/contracts/common'
import { z } from 'zod'

/** `code` is the server's error code, or `network` / `invalid_response` when there is none. */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    readonly status: number | null,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options)
    this.name = 'ApiError'
  }
}

/** The schema of an answer without a body, status 204. */
export const noContent = z.undefined()

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  /** Sent as JSON, except a `Blob`, which is sent as it is with its own type. */
  body?: unknown
  headers?: Record<string, string>
  signal?: AbortSignal
}

/** Calls the API and checks the answer against its contract. Use `noContent` for an empty answer. */
export type ApiRequest = <Schema extends z.ZodType>(
  schema: Schema,
  path: `/v1/${string}`,
  options?: RequestOptions,
) => Promise<z.output<Schema>>

type ApiSession = {
  accessToken(): string | null
  refresh(): Promise<boolean>
  onSignedOut(): void
}

export function createApi({ accessToken, refresh, onSignedOut }: ApiSession): ApiRequest {
  // A refresh token works once, so requests that fail together must share one refresh.
  let refreshing: Promise<boolean> | null = null
  const refreshOnce = () => {
    refreshing ??= refresh().finally(() => {
      refreshing = null
    })
    return refreshing
  }

  return async (schema, path, options = {}) => {
    const token = accessToken()
    let response = await send(path, options, token)
    if (response.status === 401 && token) {
      // Another request may have refreshed the token while this one was on its way.
      const refreshed = accessToken() !== token || (await refreshOnce())
      if (refreshed) response = await send(path, options, accessToken())
      if (response.status === 401) onSignedOut()
    }

    const body = await readJson(response)
    if (!response.ok) {
      const { data } = errorResponseSchema.safeParse(body)
      throw new ApiError(
        data?.error.code ?? 'invalid_response',
        response.status,
        data?.error.message ?? `Request failed with status ${response.status}`,
      )
    }
    const result = schema.safeParse(body)
    if (!result.success) {
      throw new ApiError('invalid_response', response.status, `Unexpected answer from ${path}`, {
        cause: result.error,
      })
    }
    return result.data
  }
}

async function send(path: string, options: RequestOptions, token: string | null) {
  const headers = new Headers(options.headers)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  const { body } = options
  if (body instanceof Blob) headers.set('Content-Type', body.type)
  else if (body !== undefined) headers.set('Content-Type', 'application/json')
  try {
    return await fetch(path, {
      method: options.method ?? 'GET',
      headers,
      body: body === undefined ? null : body instanceof Blob ? body : JSON.stringify(body),
      signal: options.signal ?? null,
    })
  } catch (error) {
    if (options.signal?.aborted) throw error
    throw new ApiError('network', null, 'The server could not be reached', { cause: error })
  }
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text()
  if (text === '') return undefined
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}
