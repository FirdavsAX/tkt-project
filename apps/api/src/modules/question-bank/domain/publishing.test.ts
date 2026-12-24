import { expect, test } from 'vitest'
import { contentHash, type QuestionContent } from './content'
import { findProblems, type PublishCandidate, planPublishing } from './publishing'

const content: QuestionContent = {
  instruction: null,
  prompt: 'Which word is a noun?',
  options: [
    { key: 'A', text: 'run' },
    { key: 'B', text: 'table' },
  ],
  correctOptionKey: 'B',
  explanation: 'It names a thing.',
  topicId: 'topic',
  difficulty: 'easy',
  isOriginal: true,
  sourceId: null,
}
const question = (
  changes: Partial<QuestionContent> = {},
  rest: Partial<PublishCandidate> = {},
): PublishCandidate => ({
  id: 'q',
  type: 'multiple_choice',
  setId: null,
  status: 'draft',
  moduleId: 'module',
  topicModuleId: 'module',
  content: { ...content, ...changes },
  ...rest,
})

test('a complete original question has no problems', () => {
  expect(findProblems(question())).toEqual([])
})

test.each([
  ['source_missing', question({ isOriginal: false })],
  ['prompt_missing', question({ prompt: ' ' })],
  ['explanation_missing', question({ explanation: '' })],
  ['difficulty_missing', question({ difficulty: null })],
  ['topic_missing', question({ topicId: null })],
  ['topic_not_in_module', question({}, { topicModuleId: 'other' })],
  ['correct_option_missing', question({ correctOptionKey: 'C' })],
  ['options_incomplete', question({ options: [{ key: 'B', text: 'table' }] })],
  [
    'option_keys_repeated',
    question({
      options: [
        { key: 'B', text: 'table' },
        { key: 'B', text: 'run' },
      ],
    }),
  ],
  ['instruction_missing', question({}, { type: 'matching', setId: 's' })],
  ['archived', question({}, { status: 'archived' })],
])('%s stops publishing', (problem, candidate) => {
  expect(findProblems(candidate)).toEqual([problem])
})

test('a problem in one question stops its set but nothing else', () => {
  const member = (id: string, changes: Partial<QuestionContent> = {}) =>
    question({ instruction: 'Match', ...changes }, { id, type: 'matching', setId: 's' })
  const plan = planPublishing([
    member('a'),
    member('b', { explanation: null }),
    question({}, { id: 'c' }),
  ])
  expect(plan.publishIds).toEqual(['c'])
  expect(plan.refused).toEqual([{ questionId: 'b', problems: ['explanation_missing'] }])
})

test('the content hash ignores case, spacing and option order', async () => {
  const same = {
    prompt: ' which  word is a NOUN? ',
    options: content.options.toReversed(),
  }
  expect(await contentHash(same)).toBe(await contentHash(content))
  expect(await contentHash({ ...same, prompt: 'Another' })).not.toBe(await contentHash(content))
})
