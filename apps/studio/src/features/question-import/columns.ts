import type { ImportRow } from '@exam-prep/contracts/question-import'

type TextField = Exclude<keyof ImportRow, 'row' | 'options'>

export const optionLetters = [...'ABCDEFGHI']
const optionHeader = (letter: string) => `option_${letter.toLowerCase()}`

/** File headers are the same in every language, so a template fits everyone. */
export const fieldHeaders: Record<TextField, string> = {
  set: 'set',
  instruction: 'instruction',
  prompt: 'question',
  correct: 'correct',
  explanation: 'explanation',
  topic: 'topic',
  difficulty: 'difficulty',
  original: 'original',
  sourceTitle: 'source_title',
  sourceAuthor: 'source_author',
  sourceUrl: 'source_url',
  tags: 'tags',
}

const { set, instruction, prompt, ...rest } = fieldHeaders

/** In template order. */
export const headers = [
  set,
  instruction,
  prompt,
  ...optionLetters.map(optionHeader),
  ...Object.values(rest),
]

/** Without them no row can be right, so the file is not checked at all. */
export const requiredHeaders = [prompt, optionHeader('A'), optionHeader('B'), rest.correct]

/** Excel in Uzbek and Russian splits columns at semicolons. The mark makes it read UTF-8. */
export const csvTemplate = `\uFEFF${headers.join(';')}\r\n`

export const optionHeaders = optionLetters.map(optionHeader)
