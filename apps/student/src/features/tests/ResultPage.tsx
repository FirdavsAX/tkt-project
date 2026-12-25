import { ApiError } from '@exam-prep/app-core'
import type { ClosedAttempt } from '@exam-prep/contracts/assessment-attempts'
import {
  type AnswerReview,
  buttonClass,
  EmptyState,
  ErrorState,
  LoadingState,
  Matching,
  MultipleChoice,
  Notice,
  ProgressRing,
} from '@exam-prep/ui/components'
import { type CSSProperties, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useParams, useSearchParams } from 'react-router'
import { Icon } from '../../app/icons'
import { readUnsent, writeUnsent } from './answer-sync'
import { useAttempt } from './api'
import { pointsMissing, useFacts } from './facts'
import { QuestionReport } from './QuestionReport'
import { contentLang, type Step, stepNumbers, stepsOf, toOptions } from './steps'

type ClosedQuestion = ClosedAttempt['questions'][number]

export function ResultPage() {
  const { t } = useTranslation('tests')
  const { attemptId = '' } = useParams()
  const query = useAttempt(attemptId, { refetchInterval: false })
  const { data, error } = query
  if (data?.attempt.status === 'in_progress') {
    return <Navigate to={`/practice/attempts/${attemptId}`} replace />
  }
  if (data) return <Result key={attemptId} attempt={data.attempt as ClosedAttempt} />
  const isClosed = error instanceof ApiError && error.code === 'access_required'
  const isMissing = error instanceof ApiError && error.status === 404
  return (
    <div className="tests">
      <h1>{t('result.title')}</h1>
      {isClosed || isMissing ? (
        <EmptyState
          title={t(isClosed ? 'closed' : 'notFound')}
          description={isClosed ? t('result.closedHint') : undefined}
          action={
            <Link className={buttonClass()} to="/practice/history">
              {t('history')}
            </Link>
          }
        />
      ) : query.isError ? (
        <ErrorState onRetry={() => void query.refetch()} retrying={query.isFetching} />
      ) : (
        <LoadingState />
      )}
    </div>
  )
}

function Result({ attempt }: { attempt: ClosedAttempt }) {
  const { t } = useTranslation('tests')
  const facts = useFacts()
  const { result, topics } = attempt
  const target = facts.target(attempt, result.maxScore)
  const missing = pointsMissing(attempt, result.score, result.maxScore)
  const late = useLateAnswers(attempt)
  // What to learn next comes first.
  const weakestFirst = [...topics].sort(
    (a, b) => a.score * b.maxScore - b.score * a.maxScore || b.maxScore - a.maxScore,
  )

  return (
    <div className="tests">
      <h1>{attempt.title}</h1>
      <section
        className="result"
        aria-label={t('result.title')}
        data-passed={result.passed || undefined}
      >
        <ProgressRing
          label={t('result.score')}
          value={result.score}
          max={result.maxScore}
          size="7.5rem"
        >
          {`${result.score}/${result.maxScore}`}
        </ProgressRing>
        <div className="result-text">
          <p className="result-verdict">
            <Icon name={result.passed === false ? 'target' : 'success'} />
            {result.passed === null
              ? t('result.done')
              : result.passed
                ? t('result.reached')
                : t('result.missing', { count: missing })}
          </p>
          {target && <p className="tests-note">{t('result.target', { target })}</p>}
          <p className="tests-note">
            {[facts.dateTime(attempt.startedAt), facts.spent(attempt)].filter(Boolean).join(' · ')}
          </p>
          <div className="result-actions">
            <Link className={buttonClass()} to={`/practice/tests/${attempt.assessmentId}`}>
              {t('result.back')}
            </Link>
            {attempt.questions.some(isMistake) && (
              <Link className={buttonClass('quiet')} to="/practice/mistakes">
                {t('mistakes.open', { ns: 'review' })}
              </Link>
            )}
          </div>
        </div>
      </section>
      {attempt.status === 'expired' && <Notice>{t('result.expired')}</Notice>}
      {late > 0 && <Notice tone="warning">{t('result.late', { count: late })}</Notice>}
      {weakestFirst.length > 1 && (
        <section className="tests-section">
          <h2>{t('result.topics')}</h2>
          <ul className="result-topics">
            {weakestFirst.map(({ topicId, title, score, maxScore }) => (
              <li key={topicId} style={{ '--share': score / maxScore } as CSSProperties}>
                <span>{title}</span>
                <span className="result-points">
                  {score}/{maxScore}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Answers questions={attempt.questions} />
    </div>
  )
}

/** Answers this device could not send in time. They are told once and then forgotten. */
function useLateAnswers({ id, questions }: ClosedAttempt) {
  const [count] = useState(() => Object.keys(readUnsent(id, questions)).length)
  useEffect(() => writeUnsent(id, {}), [id])
  return count
}

const isMistake = ({ review }: ClosedQuestion) => review !== null && !review.isCorrect

function Answers({ questions }: { questions: ClosedQuestion[] }) {
  const { t } = useTranslation('tests')
  const [params] = useSearchParams()
  const steps = stepsOf(questions)
  const mistakes = questions.filter(isMistake).length
  const showAll = mistakes === 0 || params.get('show') === 'all'
  const shown = showAll ? steps : steps.filter((step) => step.questions.some(isMistake))
  return (
    <section className="tests-section">
      <h2>{t('result.answers')}</h2>
      {questions.some(({ review }) => review === null) && <Notice>{t('result.held')}</Notice>}
      {mistakes > 0 && (
        <nav className="ui-tabs" aria-label={t('result.answers')}>
          <Link to="?" replace preventScrollReset aria-current={showAll ? undefined : 'page'}>
            {t('result.mistakes', { total: mistakes })}
          </Link>
          <Link
            to="?show=all"
            replace
            preventScrollReset
            aria-current={showAll ? 'page' : undefined}
          >
            {t('result.all', { total: questions.length })}
          </Link>
        </nav>
      )}
      <ul className="ui-list result-answers">
        {shown.map((step) => (
          <li key={step.key}>
            <Answer step={step} />
          </li>
        ))}
      </ul>
    </section>
  )
}

function Answer({ step }: { step: Step<ClosedQuestion> }) {
  const [open, setOpen] = useState(false)
  const [first] = step.questions
  const isSet = first.type === 'matching'
  return (
    <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>
        <span className="result-number">{stepNumbers(step)}</span>
        <span className="result-prompt" lang={contentLang}>
          {isSet ? first.instruction : first.prompt}
        </span>
        <Outcome questions={step.questions} />
      </summary>
      {/* Mounted on opening: an exam has many questions and few are read. */}
      {open && (
        <div className="result-question">
          {isSet ? (
            <Matching
              instructions={first.instruction ?? ''}
              options={toOptions(first.options)}
              questions={step.questions.map((question) => ({
                id: question.id,
                prompt: question.prompt,
                review: toReview(question),
              }))}
              value={Object.fromEntries(
                step.questions.map(({ id, selectedOptionKey }) => [
                  id,
                  selectedOptionKey ?? undefined,
                ]),
              )}
              startNumber={step.start}
              contentLang={contentLang}
            />
          ) : (
            <>
              {first.instruction && <p lang={contentLang}>{first.instruction}</p>}
              <MultipleChoice
                prompt={first.prompt}
                options={toOptions(first.options)}
                value={first.selectedOptionKey}
                review={toReview(first)}
                contentLang={contentLang}
              />
            </>
          )}
          <QuestionReport step={step} />
        </div>
      )}
    </details>
  )
}

function Outcome({ questions }: { questions: ClosedQuestion[] }) {
  const { t } = useTranslation('tests')
  if (questions.some(({ review }) => review === null)) return null
  const correct = questions.filter(({ review }) => review?.isCorrect).length
  const result = correct === questions.length ? 'correct' : 'wrong'
  return (
    <span className="ui-result" data-result={result}>
      {questions.length > 1 ? (
        `${correct}/${questions.length}`
      ) : (
        <>
          <Icon name={result === 'correct' ? 'check' : 'close'} />
          <span className="ui-visually-hidden">{t(`result.${result}`)}</span>
        </>
      )}
    </span>
  )
}

function toReview({ review }: ClosedQuestion): AnswerReview | undefined {
  return review
    ? { correctOptionId: review.correctOptionKey, explanation: review.explanation }
    : undefined
}
