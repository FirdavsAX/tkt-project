import type { ImportRow, ImportRowResult } from '@exam-prep/contracts/question-import'
import { groupSets, type ImportFile } from './read-file'

export type PreviewRow = ImportRow &
  Omit<ImportRowResult, 'contentHash'> & {
    /** An earlier line of the file with the same question. */
    sameAsRow: number | null
  }

/** Puts the answers next to the rows and finds the questions that the file repeats. */
export function toPreview(rows: ImportFile['rows'], results: ImportRowResult[]): PreviewRow[] {
  const byRow = new Map(results.map((result) => [result.row, result]))
  const firstRows = new Map<string, number>()
  return rows.map((row) => {
    const result = byRow.get(row.row)
    if (!result) throw new Error(`The server left out row ${row.row}`)
    const { contentHash, problems, warnings } = result
    const sameAsRow = firstRows.get(contentHash) ?? null
    if (problems.length === 0 && sameAsRow === null) firstRows.set(contentHash, row.row)
    return { ...row, problems, warnings, sameAsRow: problems.length === 0 ? sameAsRow : null }
  })
}

export const isDuplicate = ({ warnings, sameAsRow }: PreviewRow) =>
  sameAsRow !== null || warnings.includes('duplicate')

/** Everything that can be saved, except the questions that would repeat. */
export function initialSelection(rows: PreviewRow[]): ReadonlySet<number> {
  const groups = groupSets(rows).filter((group) =>
    group.every((row) => row.problems.length === 0 && !isDuplicate(row)),
  )
  return new Set(groups.flat().map(({ row }) => row))
}

/** A set is chosen or left out whole. */
export function toggle(rows: PreviewRow[], selection: ReadonlySet<number>, row: number) {
  const group = groupSets(rows).find((members) => members.some((member) => member.row === row))
  const next = new Set(selection)
  for (const member of group ?? []) {
    if (selection.has(row)) next.delete(member.row)
    else next.add(member.row)
  }
  return next
}
