import { createSourceSchema } from '@exam-prep/contracts/question-bank'
import {
  type ImportProblem,
  type ImportRow,
  type ImportWarning,
  importSetKey,
} from '@exam-prep/contracts/question-import'
import type { QuestionContent, QuestionOption } from './content'

export interface ImportSource {
  title: string | null
  author: string | null
  url: string | null
}

export interface PlannedRow {
  row: number
  /** `null` for a multiple choice question. */
  setKey: string | null
  /** Correct only while there are no problems. The source is found when the row is saved. */
  content: Omit<QuestionContent, 'sourceId'>
  source: ImportSource | null
  tags: string[]
  problems: ImportProblem[]
  warnings: ImportWarning[]
}

const maxLengths = { text: 5000, option: 1000, source: 500, tag: 100 }
const maxTags = 20

const difficulties = ['easy', 'medium', 'hard'] as const
/** Excel writes a ticked cell as TRUE. */
const originalWords = new Map([
  ...['yes', 'true', '1', 'ha', 'ҳа'].map((word) => [word, true] as const),
  ...['no', 'false', '0', "yo'q", 'йўқ'].map((word) => [word, false] as const),
])

// PostgreSQL cannot store the zero character.
const clean = (text: string) => text.replaceAll('\0', '').replaceAll('\r\n', '\n').trim()

/** For comparing what people type, including the different apostrophes of Uzbek. */
export const fold = (text: string) =>
  clean(text)
    .normalize('NFKC')
    .toLowerCase()
    .replaceAll(/[ʻʼ‘’`]/g, "'")
    .replaceAll(/\s+/g, ' ')

export function groupBy<Item, Key>(items: Item[], keyOf: (item: Item) => Key) {
  const groups = new Map<Key, Item[]>()
  for (const item of items) {
    const key = keyOf(item)
    const group = groups.get(key)
    if (group) group.push(item)
    else groups.set(key, [item])
  }
  return groups
}

const keyAt = (index: number) => String.fromCharCode(65 + index)

/** Unused columns at the end are dropped. An empty one between others stays, as a mistake. */
function readOptions(cells: string[]): QuestionOption[] {
  const texts = cells.map(clean)
  const count = texts.findLastIndex((text) => text !== '') + 1
  return texts.slice(0, count).map((text, index) => ({ key: keyAt(index), text }))
}

const sameOptions = (a: QuestionOption[], b: QuestionOption[]) =>
  JSON.stringify(a) === JSON.stringify(b)

/** What the rows of a set share: the first instruction and the first options given. */
function readShared(rows: ImportRow[]) {
  const instruction = rows.map((row) => clean(row.instruction)).find((text) => text !== '') ?? ''
  const options = rows.map((row) => readOptions(row.options)).find((list) => list.length > 0) ?? []
  return { instruction, options }
}

function planRow(
  row: ImportRow,
  setRows: ImportRow[] | undefined,
  /** Topics of the module by folded title. */
  topicIds: ReadonlyMap<string, string>,
): PlannedRow {
  const own = readShared([row])
  const { instruction, options } = setRows ? readShared(setRows) : own
  const prompt = clean(row.prompt)
  const explanation = clean(row.explanation)
  const correct = clean(row.correct).toUpperCase()
  const topic = fold(row.topic)
  const topicId = topicIds.get(topic) ?? null
  const difficultyWord = fold(row.difficulty)
  const difficulty = difficulties.find((known) => known === difficultyWord) ?? null
  const originalWord = fold(row.original)
  const isOriginal = originalWords.get(originalWord) ?? false
  const source = {
    title: clean(row.sourceTitle) || null,
    author: clean(row.sourceAuthor) || null,
    url: clean(row.sourceUrl) || null,
  }
  const hasSourceName = source.title !== null || source.author !== null
  const tags = [...new Set(row.tags.split(';').map(clean).filter(Boolean))]

  const problems: Record<Exclude<ImportProblem, 'set_has_problems'>, boolean> = {
    prompt_missing: prompt === '',
    options_incomplete: options.length < 2 || options.some(({ text }) => text === ''),
    correct_missing: correct === '',
    correct_not_an_option: correct !== '' && !options.some(({ key }) => key === correct),
    topic_unknown: topic !== '' && topicId === null,
    difficulty_unknown: difficultyWord !== '' && difficulty === null,
    original_unknown: originalWord !== '' && !originalWords.has(originalWord),
    source_unnamed: source.url !== null && !hasSourceName,
    source_url_invalid: !createSourceSchema.shape.url.safeParse(source.url).success,
    too_many_tags: tags.length > maxTags,
    too_long:
      [instruction, prompt, explanation].some((text) => text.length > maxLengths.text) ||
      options.some(({ text }) => text.length > maxLengths.option) ||
      [source.title, source.author].some((text) => (text ?? '').length > maxLengths.source) ||
      tags.some((tag) => tag.length > maxLengths.tag),
    set_differs:
      (own.instruction !== '' && own.instruction !== instruction) ||
      (own.options.length > 0 && !sameOptions(own.options, options)),
  }
  const warnings: Record<Exclude<ImportWarning, 'duplicate'>, boolean> = {
    instruction_missing: setRows !== undefined && instruction === '',
    explanation_missing: explanation === '',
    topic_missing: topic === '',
    difficulty_missing: difficultyWord === '',
    source_missing: !isOriginal && !hasSourceName,
  }
  return {
    row: row.row,
    setKey: setRows ? importSetKey(row.set) : null,
    content: {
      instruction: instruction || null,
      prompt,
      options,
      correctOptionKey: correct,
      explanation: explanation || null,
      topicId,
      difficulty,
      isOriginal,
    },
    source: hasSourceName ? source : null,
    tags,
    problems: namesOf(problems),
    warnings: namesOf(warnings),
  }
}

const namesOf = <Name extends string>(checks: Record<Name, boolean>) =>
  (Object.keys(checks) as Name[]).filter((name) => checks[name])

/** Reads the rows and finds what is wrong with them. One bad row stops its whole set. */
export function planRows(rows: ImportRow[], topicIds: ReadonlyMap<string, string>): PlannedRow[] {
  const sets = groupBy(rows, (row) => importSetKey(row.set))
  const planned = rows.map((row) => {
    const key = importSetKey(row.set)
    return planRow(row, key === '' ? undefined : sets.get(key), topicIds)
  })
  const badSets = new Set(
    planned.filter(({ problems }) => problems.length > 0).map(({ setKey }) => setKey),
  )
  return planned.map((row) =>
    row.setKey !== null && badSets.has(row.setKey) && row.problems.length === 0
      ? { ...row, problems: ['set_has_problems'] }
      : row,
  )
}
