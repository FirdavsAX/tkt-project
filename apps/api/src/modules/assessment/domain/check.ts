import type {
  AssessmentCheck,
  AssessmentKind,
  AssessmentProblem,
  BlueprintRule,
} from '@exam-prep/contracts/assessment-authoring'
import { cellOf, drawQuestions, type PoolQuestion } from './draw'

/** Below this many times the test's size, attempts mostly repeat the same questions. */
const recommendedPoolFactor = 2

export interface CheckedQuestion extends PoolQuestion {
  isPublished: boolean
  isInModule: boolean
}

export interface CheckedVersion {
  kind: AssessmentKind
  questionCount: number
  timeLimitMinutes: number | null
  blueprint: BlueprintRule[]
  questions: CheckedQuestion[]
  /** Published questions that belong to a chosen set but were not chosen. */
  missingSetQuestionIds: string[]
}

export function checkVersion(version: CheckedVersion): AssessmentCheck {
  const { blueprint, questionCount, questions } = version
  const usable = questions.filter((question) => question.isPublished && question.isInModule)
  const problems: AssessmentProblem[] = []

  const idsWithout = (rule: 'isPublished' | 'isInModule') =>
    questions.filter((question) => !question[rule]).map(({ id }) => id)
  const unpublished = idsWithout('isPublished')
  const foreign = idsWithout('isInModule')
  if (unpublished.length > 0) {
    problems.push({ code: 'question_not_published', questionIds: unpublished })
  }
  if (foreign.length > 0) problems.push({ code: 'question_not_in_module', questionIds: foreign })
  if (version.missingSetQuestionIds.length > 0) {
    problems.push({ code: 'set_incomplete', questionIds: version.missingSetQuestionIds })
  }
  if (version.kind === 'mock' && version.timeLimitMinutes === null) {
    problems.push({ code: 'time_limit_missing' })
  }

  const cells = new Map<string, AssessmentCheck['pool'][number]>()
  for (const { topicId, difficulty } of usable) {
    if (!topicId || !difficulty) continue
    const key = cellOf({ topicId, difficulty })
    const available = (cells.get(key)?.available ?? 0) + 1
    cells.set(key, { topicId, difficulty, available })
  }

  if (blueprint.length === 0) {
    if (questions.length !== questionCount) {
      problems.push({
        code: 'question_count_mismatch',
        required: questionCount,
        actual: questions.length,
      })
    }
  } else {
    const actual = blueprint.reduce((total, rule) => total + rule.questionCount, 0)
    if (actual !== questionCount) {
      problems.push({ code: 'blueprint_sum_mismatch', required: questionCount, actual })
    }
    const short = blueprint.flatMap(({ questionCount: required, ...cell }) => {
      const available = cells.get(cellOf(cell))?.available ?? 0
      return available < required
        ? [{ code: 'blueprint_short' as const, ...cell, required, available }]
        : []
    })
    problems.push(...short)
    if (short.length === 0 && !drawQuestions(usable, blueprint, () => 0)) {
      problems.push({ code: 'blueprint_splits_set' })
    }
  }

  const recommended = questionCount * recommendedPoolFactor
  const isSmall = version.kind === 'mock' && usable.length < recommended
  return {
    problems,
    warnings: isSmall ? [{ code: 'pool_small', recommended, available: usable.length }] : [],
    pool: [...cells.values()],
  }
}
