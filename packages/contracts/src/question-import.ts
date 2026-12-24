import { z } from 'zod'

/** Codes the import adds to the ones of the question bank. */
export const questionImportErrorCodes = [
  /** The chunks hold more rows than the import was started with. */
  'import_rows_exceeded',
] as const

export type QuestionImportErrorCode = (typeof questionImportErrorCodes)[number]

/** Rows of one request. A set never spans two requests, so it cannot have more questions. */
export const maxImportChunkRows = 50
export const maxImportRows = 2000
/** The most an Excel cell holds. */
export const maxImportCellLength = 32_767

const cell = z.string().max(maxImportCellLength)

/** One line of the file as it was typed. The server decides what is wrong with it. */
export const importRowSchema = z.object({
  /** The line number that the methodist sees in the file. */
  row: z.number().int().min(1),
  /** Rows with the same name are one matching set. Empty for a multiple choice question. */
  set: cell,
  instruction: cell,
  prompt: cell,
  /** By column: the first is option A. A set may give them only once. */
  options: z.array(cell).max(26),
  /** The letter of an option. */
  correct: cell,
  explanation: cell,
  /** The title of a topic of the module. */
  topic: cell,
  difficulty: cell,
  original: cell,
  sourceTitle: cell,
  sourceAuthor: cell,
  sourceUrl: cell,
  /** Separated by semicolons. */
  tags: cell,
})

/** Equal for the names of one set, whatever their case and spacing. */
export const importSetKey = (set: string) =>
  set.normalize('NFKC').toLowerCase().replaceAll(/\s+/g, ' ').trim()

export const importRowsSchema = z.object({
  moduleId: z.uuid(),
  /** Every row of a set must be in the same request. */
  rows: z.array(importRowSchema).min(1).max(maxImportChunkRows),
})

/** They stop the row. */
export const importProblems = [
  'prompt_missing',
  /** Fewer than two options, or an empty one between others. */
  'options_incomplete',
  'correct_missing',
  'correct_not_an_option',
  'topic_unknown',
  'difficulty_unknown',
  'original_unknown',
  'source_unnamed',
  'source_url_invalid',
  'too_many_tags',
  'too_long',
  /** The instruction or options differ from those of the set's earlier rows. */
  'set_differs',
  /** Another row of the set has a problem, and a set is saved whole. */
  'set_has_problems',
] as const

/** The row can be saved, but needs a look now or before it is published. */
export const importWarnings = [
  /** The bank has a question with the same text and options. */
  'duplicate',
  'instruction_missing',
  'explanation_missing',
  'topic_missing',
  'difficulty_missing',
  'source_missing',
] as const

export const importRowResultSchema = z.object({
  row: z.number().int(),
  problems: z.array(z.enum(importProblems)),
  warnings: z.array(z.enum(importWarnings)),
  /** Equal for rows with the same text and options, also across requests. */
  contentHash: z.string(),
})

export const importCheckSchema = z.object({ rows: z.array(importRowResultSchema) })

export const startImportSchema = z.object({
  fileName: z.string().trim().min(1).max(255),
  /** Every question row of the file, with the ones that are not saved. */
  totalRows: z.number().int().min(1).max(maxImportRows),
})

export const importBatchSchema = z.object({ id: z.uuid() })

/** Rows are checked again when they are saved. */
export const importSaveSchema = z.object({
  savedRows: z.number().int(),
  refused: z.array(importRowResultSchema),
})

export type ImportRow = z.infer<typeof importRowSchema>
export type ImportRows = z.infer<typeof importRowsSchema>
export type ImportProblem = (typeof importProblems)[number]
export type ImportWarning = (typeof importWarnings)[number]
export type ImportRowResult = z.infer<typeof importRowResultSchema>
export type StartImport = z.infer<typeof startImportSchema>
export type ImportSave = z.infer<typeof importSaveSchema>
