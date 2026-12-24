import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import type { ImportRowResult } from '@exam-prep/contracts/question-import'
import { readSheet } from 'read-excel-file/node'
import { expect, test } from 'vitest'
import { csvTemplate, headers } from './columns'
import { initialSelection, toggle, toPreview } from './preview'
import { readImportFile, toChunks, toImportFile } from './read-file'

const csv = (text: string | Uint8Array<ArrayBuffer>, name = 'questions.csv') =>
  new File([text], name)
const header = 'question,option_a,option_b,correct'

test('both templates have every column', async () => {
  const path = fileURLToPath(new URL('./template.xlsx', import.meta.url))
  expect((await readSheet(await readFile(path)))[0]).toEqual(headers)
  await expect(readImportFile(csv(csvTemplate))).rejects.toMatchObject({ code: 'empty' })
  const filled = await readImportFile(csv(`${csvTemplate};;What?;yes;no`))
  expect(filled).toMatchObject({ ignoredHeaders: [], rows: [{ row: 2, prompt: 'What?' }] })
})

test('keeps line numbers across empty lines and line breaks inside a cell', async () => {
  const { rows, ignoredHeaders } = await readImportFile(
    csv(`Question;Option_A;option_b;correct;notes\n"Two\nlines";"a;b";c;A;x\n;;;;\nLast;a;b;B;`),
  )
  expect(rows.map(({ row, prompt }) => [row, prompt])).toEqual([
    [2, 'Two\nlines'],
    [4, 'Last'],
  ])
  expect(rows[0]?.options.slice(0, 3)).toEqual(['a;b', 'c', ''])
  expect(ignoredHeaders).toEqual(['notes'])
})

test.each([
  ['type', csv(header, 'questions.xls')],
  ['columns', csv('question,option_a\nWhat?,yes')],
  ['empty', csv(header)],
  ['encoding', csv(new Uint8Array([0xd1, 0x2c, 0xe0]))],
  ['unreadable', csv(`${header}\n"never closed,a,b,A`)],
  ['unreadable', csv('not a workbook', 'questions.xlsx')],
  ['rows', csv(`${header}${'\nWhat?,a,b,A'.repeat(2001)}`)],
])('refuses a file: %s', async (code, file) => {
  await expect(readImportFile(file)).rejects.toMatchObject({ code })
})

const rowsOf = (...sets: string[]) =>
  toImportFile([
    ['set', 'question', 'option_a', 'option_b', 'correct'],
    ...sets.map((set, index) => [set, `Question ${index}`, 'a', 'b', 'A']),
  ]).rows

test('a set stays in one chunk even when its rows are apart', () => {
  const singles = Array.from({ length: 48 }, () => '')
  const chunks = toChunks(rowsOf('One', ...singles, ' one', 'ONE'))
  expect(chunks.map((chunk) => chunk.length)).toEqual([50, 1])
  expect(chunks[0]?.filter(({ set }) => set !== '')).toHaveLength(3)
  const tooMany = rowsOf(...Array.from({ length: 51 }, () => 'big'))
  expect(() => toChunks(tooMany)).toThrow(expect.objectContaining({ code: 'set' }))
})

test('duplicates and rows with problems start unselected, and a set moves as one', () => {
  const rows = rowsOf('', '', '', 's', 's')
  const result = (row: number, changes: Partial<ImportRowResult> = {}): ImportRowResult => ({
    row,
    problems: [],
    warnings: [],
    contentHash: String(row),
    ...changes,
  })
  const preview = toPreview(rows, [
    result(2),
    result(3, { contentHash: '2' }),
    result(4, { problems: ['correct_missing'] }),
    result(5),
    result(6, { warnings: ['duplicate'] }),
  ])
  expect(preview.map(({ sameAsRow }) => sameAsRow)).toEqual([null, 2, null, null, null])
  const selection = initialSelection(preview)
  expect([...selection]).toEqual([2])
  expect([...toggle(preview, selection, 6)]).toEqual([2, 5, 6])
  expect([...toggle(preview, new Set([2, 5, 6]), 5)]).toEqual([2])
})
