import type { PublishProblem } from '@exam-prep/contracts/question-bank'
import type { QuestionContent } from './content'

export interface PublishCandidate {
  id: string
  type: 'multiple_choice' | 'matching'
  setId: string | null
  status: 'draft' | 'published' | 'archived'
  moduleId: string
  /** The module of the content's topic. */
  topicModuleId: string | null
  content: QuestionContent
}

const blank = (text: string | null) => !text?.trim()

export function findProblems(question: PublishCandidate): PublishProblem[] {
  const { content } = question
  const keys = content.options.map((option) => option.key)
  const checks: Record<PublishProblem, boolean> = {
    archived: question.status === 'archived',
    prompt_missing: blank(content.prompt),
    instruction_missing: question.type === 'matching' && blank(content.instruction),
    options_incomplete:
      content.options.length < 2 || content.options.some((option) => blank(option.text)),
    option_keys_repeated: new Set(keys).size < keys.length,
    correct_option_missing:
      content.correctOptionKey === null || !keys.includes(content.correctOptionKey),
    explanation_missing: blank(content.explanation),
    topic_missing: content.topicId === null,
    topic_not_in_module: content.topicId !== null && question.topicModuleId !== question.moduleId,
    difficulty_missing: content.difficulty === null,
    source_missing: !content.isOriginal && content.sourceId === null,
  }
  return (Object.keys(checks) as PublishProblem[]).filter((problem) => checks[problem])
}

/** Splits the questions into those to publish and those refused. One bad question stops its set. */
export function planPublishing(questions: PublishCandidate[]) {
  const refused = questions
    .map((question) => ({ question, problems: findProblems(question) }))
    .filter(({ problems }) => problems.length > 0)
  const refusedIds = new Set(refused.map(({ question }) => question.id))
  const refusedSets = new Set(refused.map(({ question }) => question.setId))
  return {
    publishIds: questions
      .filter(({ id, setId }) => !refusedIds.has(id) && (setId === null || !refusedSets.has(setId)))
      .map(({ id }) => id),
    refused: refused.map(({ question, problems }) => ({ questionId: question.id, problems })),
  }
}
