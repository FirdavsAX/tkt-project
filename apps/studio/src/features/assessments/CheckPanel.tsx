import type { AssessmentProblem } from '@exam-prep/contracts/assessment-authoring'
import { Button, ErrorState, LoadingState, Notice } from '@exam-prep/ui/components'
import { type Ref, useId } from 'react'
import { useTranslation } from 'react-i18next'
import { useCheck, useTopics } from './api'
import type { ChosenQuestion } from './form'

type CheckPanelProps = {
  ref: Ref<HTMLElement>
  assessmentId: string
  moduleId: string
  /** Of the saved version, because that is what the server checks. */
  questions: readonly ChosenQuestion[]
  changed: boolean
  saving: boolean
  onSave: () => void
}

export function CheckPanel(props: CheckPanelProps) {
  const { t } = useTranslation('assessments')
  const headingId = useId()
  return (
    <section
      className="assessment-section"
      aria-labelledby={headingId}
      ref={props.ref}
      tabIndex={-1}
    >
      <h2 id={headingId}>{t('check')}</h2>
      {props.changed && <p className="assessment-muted">{t('checkOutdated')}</p>}
      <CheckResult {...props} />
    </section>
  )
}

function CheckResult({ assessmentId, moduleId, questions, saving, onSave }: CheckPanelProps) {
  const { t } = useTranslation('assessments')
  const check = useCheck(assessmentId)
  const topics = useTopics(moduleId)

  if (check.isPending) return <LoadingState />
  if (check.isError) {
    return <ErrorState onRetry={() => void check.refetch()} retrying={check.isFetching} />
  }
  const { problems, warnings } = check.data

  function textOf(problem: AssessmentProblem) {
    switch (problem.code) {
      case 'question_not_published':
      case 'question_not_in_module':
      case 'set_incomplete':
        return t(`problems.${problem.code}`, { total: problem.questionIds.length })
      case 'blueprint_short':
        return t('problems.blueprint_short', {
          topic: topics.data?.find(({ id }) => id === problem.topicId)?.title ?? '',
          difficulty: t(`difficulties.${problem.difficulty}`),
          required: problem.required,
          available: problem.available,
        })
      case 'question_count_mismatch':
        return problem.actual === 0
          ? t('problems.no_questions')
          : t('problems.question_count_mismatch', problem)
      default:
        return t(`problems.${problem.code}`, problem)
    }
  }

  const promptsOf = (problem: AssessmentProblem) =>
    'questionIds' in problem ? questions.filter(({ id }) => problem.questionIds.includes(id)) : []

  return (
    <>
      {problems.length === 0 && <Notice tone="success">{t('checkPassed')}</Notice>}
      {problems.length > 0 && (
        <Notice tone="danger" title={t('problemsTitle')}>
          <ul className="assessment-problems">
            {problems.map((problem) => (
              <li key={JSON.stringify(problem)}>
                {textOf(problem)}
                {promptsOf(problem).length > 0 && (
                  <ul>
                    {promptsOf(problem).map(({ id, prompt }) => (
                      <li key={id}>{prompt}</li>
                    ))}
                  </ul>
                )}
                {problem.code === 'set_incomplete' && (
                  <Button loading={saving} onClick={onSave}>
                    {t('addMissing')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Notice>
      )}
      {warnings.map((warning) => (
        <Notice key={warning.code} tone="warning">
          {t(`warnings.${warning.code}`, warning)}
        </Notice>
      ))}
    </>
  )
}
