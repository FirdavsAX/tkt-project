import { expect, test } from 'vitest'
import { splitTitle } from './ModuleTitle'

test.each([
  ['Module 1: Lesson planning', 'Module 1', 'Lesson planning'],
  ['Module 1: Reading: skills', 'Module 1', 'Reading: skills'],
  ['Lesson planning', null, 'Lesson planning'],
  ['Module 1:', null, 'Module 1:'],
  ['A long name that is not a number: rest', null, 'A long name that is not a number: rest'],
])('%s', (title, label, name) => {
  expect(splitTitle(title)).toEqual([label, name])
})
