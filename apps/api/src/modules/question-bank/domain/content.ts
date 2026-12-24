export interface QuestionOption {
  key: string
  text: string
}

/** Everything a version stores. A change to any of it on a published question means a new version. */
export interface QuestionContent {
  instruction: string | null
  prompt: string
  options: QuestionOption[]
  correctOptionKey: string | null
  explanation: string | null
  topicId: string | null
  difficulty: 'easy' | 'medium' | 'hard' | null
  isOriginal: boolean
  sourceId: string | null
}

/** Drops the other fields of a row, such as its IDs and dates. */
export const contentOf = (row: QuestionContent): QuestionContent => ({
  instruction: row.instruction,
  prompt: row.prompt,
  options: row.options.map(({ key, text }) => ({ key, text })),
  correctOptionKey: row.correctOptionKey,
  explanation: row.explanation,
  topicId: row.topicId,
  difficulty: row.difficulty,
  isOriginal: row.isOriginal,
  sourceId: row.sourceId,
})

export const sameContent = (a: QuestionContent, b: QuestionContent) =>
  JSON.stringify(contentOf(a)) === JSON.stringify(contentOf(b))

const normalise = (text: string) =>
  text.normalize('NFKC').toLowerCase().replaceAll(/\s+/g, ' ').trim()

/** Equal for the same prompt and options, whatever their case, spacing or order. */
export async function contentHash(content: Pick<QuestionContent, 'prompt' | 'options'>) {
  const options = content.options.map((option) => normalise(option.text)).sort()
  const text = JSON.stringify([normalise(content.prompt), ...options])
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}
