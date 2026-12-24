import type {
  CreateQuestion,
  CreateQuestionSet,
  Question,
  QuestionSet,
  QuestionVersion,
  UpdateQuestion,
  UpdateQuestionSet,
} from '@exam-prep/contracts/question-bank'

export type Difficulty = NonNullable<QuestionVersion['difficulty']>
export type QuestionType = Question['type']

/** `localId` stays with an option while its letter changes with its place in the list. */
export type OptionForm = { localId: string; text: string }

export type ItemForm = {
  localId: string
  /** Missing until the question is saved. */
  id?: string
  /** Was published at least once, so it cannot leave its set. */
  isPublished: boolean
  prompt: string
  /** `localId` of an option. */
  correctOption: string | null
  explanation: string
  topicId: string | null
  difficulty: Difficulty | null
  isOriginal: boolean
  sourceId: string | null
}

/** A multiple choice question has one item. A matching set has one per question. */
export type QuestionForm = {
  type: QuestionType
  moduleId: string
  instruction: string
  options: OptionForm[]
  items: ItemForm[]
}

export const maxOptions = 26
export const maxItems = 50

let lastLocalId = 0
const newLocalId = () => `new-${++lastLocalId}`

export const letterAt = (index: number) => String.fromCharCode(65 + index)

export const emptyOption = (): OptionForm => ({ localId: newLocalId(), text: '' })

export const emptyItem = (): ItemForm => ({
  localId: newLocalId(),
  isPublished: false,
  prompt: '',
  correctOption: null,
  explanation: '',
  topicId: null,
  difficulty: null,
  isOriginal: true,
  sourceId: null,
})

export const emptyForm = (type: QuestionType): QuestionForm => ({
  type,
  moduleId: '',
  instruction: '',
  options: [emptyOption(), emptyOption(), emptyOption()],
  items: [emptyItem()],
})

const toOptions = (options: QuestionVersion['options']): OptionForm[] =>
  options.map(({ key, text }) => ({ localId: key, text }))

const toItem = (
  version: QuestionVersion,
  question: Pick<Question, 'id' | 'publishedVersionId'>,
): ItemForm => ({
  localId: question.id,
  id: question.id,
  isPublished: question.publishedVersionId !== null,
  prompt: version.prompt,
  correctOption: version.correctOptionKey,
  explanation: version.explanation ?? '',
  topicId: version.topicId,
  difficulty: version.difficulty,
  isOriginal: version.isOriginal,
  sourceId: version.source?.id ?? null,
})

export const versionToForm = (question: Question, version: QuestionVersion): QuestionForm => ({
  type: question.type,
  moduleId: question.moduleId,
  instruction: version.instruction ?? '',
  options: toOptions(version.options),
  items: [toItem(version, question)],
})

export const questionToForm = (question: Question) => versionToForm(question, question.current)

export const setToForm = (set: QuestionSet): QuestionForm => ({
  type: 'matching',
  moduleId: set.moduleId,
  instruction: set.instruction,
  options: toOptions(set.options),
  items: set.questions.map((question) => toItem(question.current, question)),
})

const toBodyOptions = ({ options }: QuestionForm) =>
  options.map(({ text }, index) => ({ key: letterAt(index), text }))

function toBodyItem({ options }: QuestionForm, item: ItemForm) {
  const correct = options.findIndex(({ localId }) => localId === item.correctOption)
  return {
    prompt: item.prompt,
    correctOptionKey: correct < 0 ? null : letterAt(correct),
    explanation: item.explanation.trim() || null,
    topicId: item.topicId,
    difficulty: item.difficulty,
    isOriginal: item.isOriginal,
    sourceId: item.sourceId,
  }
}

export function toQuestionBody(form: QuestionForm): UpdateQuestion {
  const [item = emptyItem()] = form.items
  return {
    ...toBodyItem(form, item),
    instruction: form.instruction.trim() || null,
    options: toBodyOptions(form),
  }
}

export const toSetBody = (form: QuestionForm): UpdateQuestionSet => ({
  instruction: form.instruction,
  options: toBodyOptions(form),
  questions: form.items.map((item) => ({
    ...toBodyItem(form, item),
    ...(item.id && { id: item.id }),
  })),
})

export const toNewQuestionBody = (form: QuestionForm): CreateQuestion => ({
  ...toQuestionBody(form),
  moduleId: form.moduleId,
})

export const toNewSetBody = (form: QuestionForm): CreateQuestionSet => ({
  ...toSetBody(form),
  moduleId: form.moduleId,
})

export const sameForm = (a: QuestionForm, b: QuestionForm) =>
  a === b || JSON.stringify(toNewSetBody(a)) === JSON.stringify(toNewSetBody(b))
