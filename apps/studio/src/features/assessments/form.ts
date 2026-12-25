import {
  type Assessment,
  type AssessmentContent,
  type AssessmentKind,
  type AssessmentVersion,
  assessmentContentSchema,
  type BlueprintRule,
  blueprintRuleSchema,
} from '@exam-prep/contracts/assessment-authoring'
import { difficultySchema } from '@exam-prep/contracts/question-bank'

export type ChosenQuestion = AssessmentVersion['questions'][number]
export type Target = 'none' | 'points' | 'percent'

export const difficulties = difficultySchema.options
export const targets: readonly Target[] = ['none', 'points', 'percent']

/** Numbers stay as typed, so a mistake is shown and not silently dropped. */
export type Form = {
  title: string
  description: string
  questionCount: string
  timeLimitMinutes: string
  target: Target
  targetValue: string
  attemptLimit: string
  attemptWindowHours: string
  /** Typed counts by `cellOf`. */
  blueprint: Readonly<Record<string, string>>
  questions: readonly ChosenQuestion[]
}

type Cell = Pick<BlueprintRule, 'topicId' | 'difficulty'>
export const cellOf = ({ topicId, difficulty }: Cell) => `${topicId} ${difficulty}`

const typed = (value: number | null) => (value === null ? '' : String(value))
const parsed = (text: string) => (text.trim() === '' ? null : Number(text))

/** The version on the screen: the draft when there is one, otherwise the published version. */
export function newestVersion({ draft, published }: Assessment): AssessmentVersion {
  const version = draft ?? published
  if (!version) throw new Error('A test always has a version')
  return version
}

export function formOf(version: AssessmentVersion): Form {
  const { passScore, passPercent } = version
  let target: Target = 'none'
  if (passScore !== null) target = 'points'
  else if (passPercent !== null) target = 'percent'
  return {
    title: version.title,
    description: version.description ?? '',
    questionCount: typed(version.questionCount),
    timeLimitMinutes: typed(version.timeLimitMinutes),
    target,
    targetValue: typed(passScore ?? passPercent),
    attemptLimit: typed(version.attemptLimit),
    attemptWindowHours: typed(version.attemptWindowHours),
    blueprint: Object.fromEntries(
      version.blueprint.map((rule) => [cellOf(rule), String(rule.questionCount)]),
    ),
    questions: version.questions,
  }
}

function rulesOf(blueprint: Form['blueprint']) {
  return Object.entries(blueprint).flatMap(([cell, text]) => {
    const questionCount = parsed(text)
    if (!questionCount && !Number.isNaN(questionCount)) return []
    const [topicId = '', difficulty = ''] = cell.split(' ')
    return [{ topicId, difficulty, questionCount }]
  })
}

/** What the form would save. It may still be wrong: `readForm` checks it. */
export function draftOf(form: Form, kind: AssessmentKind) {
  const target = parsed(form.targetValue)
  return {
    title: form.title.trim(),
    description: form.description.trim() || null,
    // A practice test always asks every chosen question. An empty draft still needs a number.
    questionCount:
      kind === 'practice' ? Math.max(1, form.questions.length) : parsed(form.questionCount),
    timeLimitMinutes: parsed(form.timeLimitMinutes),
    passScore: form.target === 'points' ? target : null,
    passPercent: form.target === 'percent' ? target : null,
    attemptLimit: parsed(form.attemptLimit),
    attemptWindowHours: parsed(form.attemptWindowHours),
    questionIds: form.questions.map(({ id }) => id),
    blueprint: rulesOf(form.blueprint).toSorted((a, b) =>
      cellOf(a as Cell).localeCompare(cellOf(b as Cell)),
    ),
  }
}

export const isChanged = (form: Form, saved: AssessmentVersion, kind: AssessmentKind) =>
  // A chosen target without its number is a change too, though it cannot be saved yet.
  form.target !== formOf(saved).target ||
  JSON.stringify(draftOf(form, kind)) !==
    JSON.stringify({
      ...draftOf(formOf(saved), kind),
      // For a practice test the saved number can differ from the questions, after a set grew.
      questionCount: saved.questionCount,
    })

export type FormField =
  | 'title'
  | 'description'
  | 'questionCount'
  | 'timeLimitMinutes'
  | 'targetValue'
  | 'attemptLimit'
  | 'attemptWindowHours'
  | 'questionIds'
  | 'blueprint'

/** Uses the server's own contract, so both refuse the same things. */
export function readForm(
  form: Form,
  kind: AssessmentKind,
): { content: AssessmentContent | null; errors: ReadonlySet<FormField> } {
  const { success, data, error } = assessmentContentSchema.safeParse(draftOf(form, kind))
  const errors = new Set(
    (error?.issues ?? []).map(({ path: [name] }) =>
      name === 'passScore' || name === 'passPercent' ? 'targetValue' : (name as FormField),
    ),
  )
  // An empty target would otherwise be saved as no target at all.
  if (form.target !== 'none' && form.targetValue.trim() === '') errors.add('targetValue')
  return { content: success && errors.size === 0 ? data : null, errors }
}

/** A single question, or a whole matching set, which moves and leaves together. */
export type Block<Q> = { key: string; setId: string | null; start: number; questions: Q[] }

export const blockKey = ({ id, setId }: { id: string; setId: string | null }) => setId ?? id

export function blocksOf<Q extends { id: string; setId: string | null }>(questions: readonly Q[]) {
  const blocks = new Map<string, Block<Q>>()
  for (const question of questions) {
    const key = blockKey(question)
    const block = blocks.get(key)
    if (block) block.questions.push(question)
    else blocks.set(key, { key, setId: question.setId, start: 0, questions: [question] })
  }
  let start = 1
  for (const block of blocks.values()) {
    block.start = start
    start += block.questions.length
  }
  return [...blocks.values()]
}

export function moveBlock(questions: readonly ChosenQuestion[], from: number, to: number) {
  const blocks = blocksOf(questions)
  const [moved] = blocks.splice(from, 1)
  if (moved) blocks.splice(to, 0, moved)
  return blocks.flatMap((block) => block.questions)
}

/** Usable questions by `cellOf`. Only published ones can reach a student. */
export function countAvailable(questions: readonly ChosenQuestion[]) {
  const counts = new Map<string, number>()
  for (const { status, topicId, difficulty } of questions) {
    if (status !== 'published' || !topicId || !difficulty) continue
    const cell = cellOf({ topicId, difficulty })
    counts.set(cell, (counts.get(cell) ?? 0) + 1)
  }
  return counts
}

const cellCount = blueprintRuleSchema.shape.questionCount

/** Null means a typing mistake. An empty cell takes no questions. */
export function readCell(text = '') {
  const count = parsed(text)
  return count === null || count === 0 ? 0 : (cellCount.safeParse(count).data ?? null)
}

/** Cells with a typing mistake count as zero until it is fixed. */
export const plannedIn = (text: string | undefined) => readCell(text) ?? 0

export const totalPlanned = (blueprint: Form['blueprint']) =>
  Object.values(blueprint).reduce((total, text) => total + plannedIn(text), 0)
