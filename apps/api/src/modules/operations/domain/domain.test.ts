import { issueStatuses } from '@exam-prep/contracts/issues'
import { expect, test } from 'vitest'
import { statusesBefore } from './issue-status'
import { fillText } from './message-text'

test('a report never becomes new again, and a closed one can only be reopened', () => {
  expect(statusesBefore('new')).toEqual([])
  for (const closed of ['resolved', 'rejected'] as const) {
    expect(issueStatuses.filter((status) => statusesBefore(status).includes(closed))).toEqual([
      'in_progress',
    ])
  }
})

test('a message is filled with its values and never sent with a gap', () => {
  expect(fillText('{{a}} and {{b}}', { a: '$& {{b}}', b: 2 })).toBe('$& {{b}} and 2')
  expect(() => fillText('{{a}}')).toThrow('"a"')
})
