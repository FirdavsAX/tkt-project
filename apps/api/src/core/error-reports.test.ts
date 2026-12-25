import type { ErrorEvent } from '@sentry/cloudflare'
import { DrizzleQueryError } from 'drizzle-orm/errors'
import { expect, test } from 'vitest'
import { cleanReport } from './error-reports'

test('a report keeps the location of the error and drops personal data', () => {
  const error = new DrizzleQueryError('select $1', ['Aziza', 'token'], new Error('timeout'))
  const event: ErrorEvent = {
    type: undefined,
    user: { ip_address: '10.0.0.1' },
    extra: { name: 'Aziza' },
    breadcrumbs: [{ message: 'https://api.telegram.org/bot123/sendMessage' }],
    request: {
      method: 'GET',
      url: 'https://api.example/v1/files/1?signature=token',
      query_string: 'signature=token',
      headers: { authorization: 'Bearer token' },
      cookies: { refresh_token: 'token' },
    },
    exception: {
      values: [
        {
          type: 'DrizzleQueryError',
          value: error.message,
          stacktrace: { frames: [{ function: 'run', vars: { name: 'Aziza' } }] },
        },
      ],
    },
  }
  const report = cleanReport(event, { originalException: error })

  expect(report).toEqual({
    type: undefined,
    request: { method: 'GET', url: 'https://api.example/v1/files/1' },
    exception: {
      values: [
        {
          type: 'DrizzleQueryError',
          value: 'Failed query: select $1',
          stacktrace: { frames: [{ function: 'run' }] },
        },
      ],
    },
  })
})

test('a database error inside a failed job does not repeat the rejected value', () => {
  const cause = Object.assign(new Error('invalid input syntax for type bigint: "Aziza"'), {
    code: '22P02',
  })
  const query = new DrizzleQueryError('select $1', ['Aziza'], cause)
  const job = new Error('Job reminders failed', { cause: query })
  const error = new AggregateError([job], 'Scheduled jobs failed')
  const values = [cause, query, job, error].map(({ message }) => ({ value: message }))
  const report = cleanReport(
    { type: undefined, exception: { values } },
    { originalException: error },
  )

  expect(report.exception?.values?.map(({ value }) => value)).toEqual([
    'Database error 22P02',
    'Failed query: select $1',
    'Job reminders failed',
    'Scheduled jobs failed',
  ])
})
