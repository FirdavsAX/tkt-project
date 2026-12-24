import type { ImportProblem, ImportRow, ImportWarning } from '@exam-prep/contracts/question-import'
import { expect, test } from 'vitest'
import { fold, planRows } from './import-rows'

const topicIds = new Map([[fold('Oʻqish koʻnikmasi'), 'topic-1']])

const row = (changes: Partial<ImportRow> = {}): ImportRow => ({
  row: 2,
  set: '',
  instruction: '',
  prompt: 'Which word is a noun?',
  options: ['run', 'table', '', ''],
  correct: 'b',
  explanation: 'It names a thing.',
  topic: "o'qish  Ko'nikmasi",
  difficulty: 'Easy',
  original: 'yes',
  sourceTitle: '',
  sourceAuthor: '',
  sourceUrl: '',
  tags: 'nouns; ; words;nouns',
  ...changes,
})
const plan = (changes?: Partial<ImportRow>) => planRows([row(changes)], topicIds)[0]

test('reads a complete row', () => {
  expect(plan()).toEqual({
    row: 2,
    setKey: null,
    content: {
      instruction: null,
      prompt: 'Which word is a noun?',
      options: [
        { key: 'A', text: 'run' },
        { key: 'B', text: 'table' },
      ],
      correctOptionKey: 'B',
      explanation: 'It names a thing.',
      topicId: 'topic-1',
      difficulty: 'easy',
      isOriginal: true,
    },
    source: null,
    tags: ['nouns', 'words'],
    problems: [],
    warnings: [],
  })
})

test.each<[Partial<ImportRow>, ImportProblem[]]>([
  [{ prompt: ' ' }, ['prompt_missing']],
  [{ options: ['run', '', 'table'], correct: 'A' }, ['options_incomplete']],
  [{ options: ['run'], correct: 'A' }, ['options_incomplete']],
  [{ correct: '' }, ['correct_missing']],
  [{ correct: 'C' }, ['correct_not_an_option']],
  [{ topic: 'Unknown' }, ['topic_unknown']],
  [{ difficulty: 'very hard' }, ['difficulty_unknown']],
  [{ original: 'maybe' }, ['original_unknown']],
  [{ sourceUrl: 'https://example.com' }, ['source_unnamed']],
  [{ sourceTitle: 'Book', sourceUrl: 'javascript:alert(1)' }, ['source_url_invalid']],
  [{ tags: Array.from({ length: 21 }, (_, index) => `t${index}`).join(';') }, ['too_many_tags']],
  [{ prompt: 'a'.repeat(5001) }, ['too_long']],
])('refuses %j', (changes, problems) => {
  expect(plan(changes)?.problems).toEqual(problems)
})

test('a row that is only incomplete gets warnings', () => {
  const warnings: ImportWarning[] = [
    'explanation_missing',
    'topic_missing',
    'difficulty_missing',
    'source_missing',
  ]
  expect(plan({ explanation: '', topic: '', difficulty: '', original: '' })).toMatchObject({
    problems: [],
    warnings,
  })
})

test('a set shares the instruction and options given once', () => {
  const [first, second] = planRows(
    [
      row({ set: 'Set 1', instruction: 'Match' }),
      row({ row: 3, set: ' set  1', options: [], correct: 'A' }),
    ],
    topicIds,
  )
  expect(second).toMatchObject({ setKey: first?.setKey, problems: [] })
  expect(second?.content).toMatchObject({
    instruction: 'Match',
    options: first?.content.options,
    correctOptionKey: 'A',
  })
})

test('one bad row stops its set and nothing else', () => {
  const planned = planRows(
    [
      row({ set: 'one' }),
      row({ set: 'one', options: ['other', 'words'] }),
      row({ set: 'two' }),
      row(),
      row({ prompt: '' }),
    ],
    topicIds,
  )
  expect(planned.map(({ problems }) => problems)).toEqual([
    ['set_has_problems'],
    ['set_differs'],
    [],
    [],
    ['prompt_missing'],
  ])
})
