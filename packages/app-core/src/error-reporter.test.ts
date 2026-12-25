// @vitest-environment jsdom
import { expect, test } from 'vitest'
import { cleanReport } from './error-reporter'

test('a report drops sign-in data from the address', () => {
  history.replaceState(null, '', '/login?code=secret#tgWebAppData=secret')
  const report = cleanReport({
    type: undefined,
    user: { id: '1' },
    request: { url: location.href, headers: { Referer: location.href } },
    exception: { values: [{ type: 'Error', value: 'boom' }] },
  })
  expect(report).toEqual({
    type: undefined,
    request: { url: `${location.origin}/login` },
    exception: { values: [{ type: 'Error', value: 'boom' }] },
  })
})
