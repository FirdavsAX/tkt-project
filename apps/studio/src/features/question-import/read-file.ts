import {
  type ImportRow,
  importSetKey,
  maxImportCellLength,
  maxImportChunkRows,
  maxImportRows,
} from '@exam-prep/contracts/question-import'
import { fieldHeaders, headers, optionHeaders, requiredHeaders } from './columns'

const maxFileBytes = 10 * 1024 * 1024

export type FileProblemCode =
  'type' | 'size' | 'unreadable' | 'encoding' | 'columns' | 'empty' | 'rows' | 'set'

/** The whole file is refused. `code` has a text in the language file. */
export class FileProblem extends Error {
  override name = 'FileProblem'

  constructor(
    readonly code: FileProblemCode,
    readonly details: Record<string, string | number> = {},
  ) {
    super(code)
  }
}

export type ImportFile = {
  rows: ImportRow[]
  /** Headers that mean nothing here, perhaps mistyped. */
  ignoredHeaders: string[]
}

export async function readImportFile(file: File): Promise<ImportFile> {
  if (file.size > maxFileBytes) throw new FileProblem('size', { megabytes: 10 })
  const extension = file.name.toLowerCase().split('.').at(-1)
  if (extension === 'xlsx') return toImportFile(await readXlsx(file))
  if (extension === 'csv') return toImportFile(await readCsv(file))
  throw new FileProblem('type')
}

/** The readers are loaded only when a file is chosen. */
async function readXlsx(file: File): Promise<string[][]> {
  const { readSheet } = await import('read-excel-file/browser')
  try {
    const rows = await readSheet(file)
    return rows.map((row) => row.map(cellText))
  } catch (cause) {
    console.error(cause)
    throw new FileProblem('unreadable')
  }
}

function cellText(value: unknown) {
  if (value === null || value === undefined) return ''
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value)
}

async function readCsv(file: File): Promise<string[][]> {
  const [{ default: Papa }, bytes] = await Promise.all([import('papaparse'), file.arrayBuffer()])
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw new FileProblem('encoding')
  }
  // Headers have none of these characters inside, so the first one found splits the columns.
  const delimiter = text.match(/[,;\t]/)?.[0] ?? ','
  const { data, errors } = Papa.parse<string[]>(text, { delimiter })
  if (errors.some(({ type }) => type === 'Quotes')) throw new FileProblem('unreadable')
  return data
}

export function toImportFile([first = [], ...lines]: string[][]): ImportFile {
  const names = first.map((name) => name.trim().toLowerCase())
  const missing = requiredHeaders.filter((header) => !names.includes(header))
  if (missing.length > 0) throw new FileProblem('columns', { columns: missing.join(', ') })

  const rows = lines
    // The header is line 1.
    .map((cells, index) => ({ cells, row: index + 2 }))
    .filter(({ cells }) => cells.some((cell) => cell.trim() !== ''))
    .map(({ cells, row }) => {
      // The server refuses a text of this length, so nothing is cut unnoticed.
      const at = (header: string) =>
        (cells[names.indexOf(header)] ?? '').slice(0, maxImportCellLength)
      const fields = Object.entries(fieldHeaders).map(([field, header]) => [field, at(header)])
      return { ...Object.fromEntries(fields), row, options: optionHeaders.map(at) } as ImportRow
    })
  if (rows.length === 0) throw new FileProblem('empty')
  if (rows.length > maxImportRows) throw new FileProblem('rows', { max: maxImportRows })
  return {
    rows,
    ignoredHeaders: names.filter((name) => name !== '' && !headers.includes(name)),
  }
}

/** Rows of a set by its key. A multiple choice question is alone. */
export function groupSets<Row extends { row: number; set: string }>(rows: Row[]): Row[][] {
  const groups = new Map<string | number, Row[]>()
  for (const row of rows) {
    const key = importSetKey(row.set) || row.row
    groups.set(key, [...(groups.get(key) ?? []), row])
  }
  return [...groups.values()]
}

/** Splits the rows into requests without splitting a set. */
export function toChunks(rows: ImportRow[]): ImportRow[][] {
  const chunks: ImportRow[][] = []
  for (const group of groupSets(rows)) {
    if (group.length > maxImportChunkRows) {
      throw new FileProblem('set', { set: group[0]?.set ?? '', max: maxImportChunkRows })
    }
    const last = chunks.at(-1)
    if (last && last.length + group.length <= maxImportChunkRows) last.push(...group)
    else chunks.push([...group])
  }
  return chunks
}
