import { ApiError, QueryContent } from '@exam-prep/app-core'
import type { StudentAssessment } from '@exam-prep/contracts/assessment-attempts'
import { Button, buttonClass, EmptyState, List, Notice } from '@exam-prep/ui/components'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'
import { BackLink } from '../catalog/BackLink'
import { ClosedPart } from '../catalog/ClosedPart'
import { AttemptRow } from './AttemptRow'
import { useErrorText, useRecentAttempts, useStartAttempt, useTest } from './api'
import { useFacts } from './facts'

/** What to know before starting, then the button, then earlier attempts. */
export function TestPage() {
  const { t } = useTranslation('tests')
  const { assessmentId = '' } = useParams()
  const test = useTest(assessmentId)
  if (test.error instanceof ApiError && test.error.status === 404) {
    return (
      <div className="tests">
        <h1>{t('title')}</h1>
        <EmptyState
          title={t('notFound')}
          action={
            <Link className={buttonClass()} to="/practice">
              {t('toTests')}
            </Link>
          }
        />
      </div>
    )
  }
  return (
    <div className="tests">
      <BackLink to={test.data ? `/practice?module=${test.data.moduleId}` : '/practice'}>
        {t('title')}
      </BackLink>
      <h1>{test.data?.title ?? t('title')}</h1>
      <QueryContent query={test}>{(data) => <Test key={data.id} test={data} />}</QueryContent>
    </div>
  )
}

function Test({ test }: { test: StudentAssessment }) {
  const { t } = useTranslation('tests')
  const facts = useFacts()
  const target = facts.target(test, test.questionCount)
  const rows = [
    [t('facts.questions'), test.questionCount],
    [
      t('facts.time'),
      test.timeLimitMinutes === null ? t('facts.noLimit') : facts.minutes(test.timeLimitMinutes),
    ],
    target && [t('facts.target'), target],
    test.attemptLimit !== null && [
      t('facts.attempts'),
      t('facts.attemptsPer', { count: test.attemptLimit, hours: test.attemptWindowHours }),
    ],
  ].filter((row) => Array.isArray(row))

  return (
    <>
      {test.description && <p className="tests-description">{test.description}</p>}
      <dl className="tests-facts">
        {rows.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <Start test={test} />
      <Attempts assessmentId={test.id} />
    </>
  )
}

function Start({ test }: { test: StudentAssessment }) {
  const { t } = useTranslation('tests')
  const { time } = useFacts()
  const navigate = useNavigate()
  const errorText = useErrorText()
  const start = useStartAttempt(test.id)

  if (!test.hasAccess) return <ClosedPart moduleId={test.moduleId}>{t('closed')}</ClosedPart>
  if (test.activeAttemptId) {
    return (
      <Link
        className={`${buttonClass('primary')} tests-start`}
        to={`/practice/attempts/${test.activeAttemptId}`}
      >
        {t('continue')}
      </Link>
    )
  }
  if (test.nextAttemptAt) {
    return <Notice>{t('nextAttempt', { time: time(test.nextAttemptAt) })}</Notice>
  }
  return (
    <>
      {test.timeLimitMinutes !== null && (
        <ul className="tests-rules">
          <li>{t('rules.clock')}</li>
          <li>{t('rules.offline')}</li>
          <li>{t('rules.late')}</li>
        </ul>
      )}
      {start.error && (
        <Notice tone="danger" announce>
          {errorText(start.error)}
        </Notice>
      )}
      <div className="tests-start">
        <Button
          variant="primary"
          loading={start.isPending}
          onClick={() =>
            start.mutate(undefined, {
              onSuccess: ({ id }) => void navigate(`/practice/attempts/${id}`),
            })
          }
        >
          {t('start')}
        </Button>
      </div>
    </>
  )
}

function Attempts({ assessmentId }: { assessmentId: string }) {
  const { t } = useTranslation('tests')
  const attempts = useRecentAttempts(assessmentId)
  const closed = attempts.data?.filter(({ status }) => status !== 'in_progress') ?? []
  if (closed.length === 0) return null
  return (
    <section className="tests-section">
      <h2>{t('earlier')}</h2>
      <List label={t('earlier')}>
        {closed.map((attempt) => (
          <AttemptRow key={attempt.id} attempt={attempt} named={false} />
        ))}
      </List>
    </section>
  )
}
