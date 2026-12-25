import { QueryContent } from '@exam-prep/app-core'
import type { AttemptSummary, StudentAssessment } from '@exam-prep/contracts/assessment-attempts'
import { Badge, buttonClass, EmptyState, List, ListItem } from '@exam-prep/ui/components'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { Icon, RowIcon } from '../../app/icons'
import { ClosedPart } from '../catalog/ClosedPart'
import { splitTitle } from '../catalog/ModuleTitle'
import { useDueCards, useModules, useRecentAttempts, useTests } from './api'
import { useFacts } from './facts'
import { attemptPath } from './steps'

type Module = { id: string; title: string; hasAccess: boolean }

export function PracticePage() {
  const { t } = useTranslation('tests')
  const modules = useModules()
  const attempts = useRecentAttempts()
  return (
    <div className="tests">
      <div className="tests-heading">
        <h1>{t('title')}</h1>
        {attempts.data && attempts.data.length > 0 && (
          <Link className="tests-link" to="/practice/history">
            <Icon name="history" />
            {t('history')}
          </Link>
        )}
      </div>
      {attempts.data
        ?.filter(({ status }) => status === 'in_progress')
        .map((attempt) => (
          <Continue key={attempt.id} attempt={attempt} />
        ))}
      <Cards />
      <QueryContent query={modules}>
        {(list) => <Modules modules={list} attempts={attempts.data ?? []} />}
      </QueryContent>
    </div>
  )
}

function Continue({ attempt }: { attempt: AttemptSummary }) {
  const { t } = useTranslation('tests')
  const { time } = useFacts()
  return (
    <section className="tests-continue" aria-label={t('inProgress')}>
      <div>
        <h2>{attempt.title}</h2>
        <p className="tests-note">
          {attempt.deadlineAt
            ? t('openUntil', { time: time(attempt.deadlineAt) })
            : t('answersSaved')}
        </p>
      </div>
      <Link className={buttonClass('primary')} to={attemptPath(attempt)}>
        {t('continue')}
      </Link>
    </section>
  )
}

function Cards() {
  const { t } = useTranslation('review')
  const due = useDueCards()
  return (
    <List>
      <ListItem
        start={<RowIcon name="cards" />}
        title={<Link to="/practice/cards">{t('title')}</Link>}
        note={due.data ? t('due', { count: due.data }) : undefined}
      />
    </List>
  )
}

function Modules({ modules, attempts }: { modules: Module[]; attempts: AttemptSummary[] }) {
  const { t } = useTranslation('tests')
  const [params] = useSearchParams()
  const current =
    modules.find(({ id }) => id === params.get('module')) ??
    modules.find(({ hasAccess }) => hasAccess) ??
    modules[0]
  if (!current) return <EmptyState title={t('empty')} description={t('emptyHint')} />
  // Whole titles do not fit side by side, so the tabs take the numbers when each has its own.
  const labels = modules.map(({ title }) => splitTitle(title)[0])
  const isShort = labels.every(Boolean) && new Set(labels).size === modules.length
  return (
    <>
      {modules.length > 1 && (
        <nav className="ui-tabs" aria-label={t('modules')}>
          {modules.map(({ id, title }, index) => (
            <Link
              key={id}
              to={`/practice?module=${id}`}
              replace
              preventScrollReset
              aria-current={id === current.id ? 'page' : undefined}
            >
              {isShort ? labels[index] : title}
            </Link>
          ))}
        </nav>
      )}
      {modules.length > 1 && isShort && (
        <p className="tests-module">{splitTitle(current.title)[1]}</p>
      )}
      <ModuleTests key={current.id} module={current} attempts={attempts} />
    </>
  )
}

function ModuleTests({ module, attempts }: { module: Module; attempts: AttemptSummary[] }) {
  const { t } = useTranslation('tests')
  const tests = useTests(module.id)
  return (
    <QueryContent query={tests}>
      {(list) =>
        list.length === 0 ? (
          <EmptyState title={t('empty')} description={t('emptyHint')} />
        ) : (
          <>
            {!module.hasAccess && <ClosedPart moduleId={module.id}>{t('closed')}</ClosedPart>}
            {(['mock', 'practice'] as const).map((kind) => (
              <TestList
                key={kind}
                title={t(`kinds.${kind}`)}
                tests={list.filter((test) => test.kind === kind)}
                attempts={attempts}
              />
            ))}
          </>
        )
      }
    </QueryContent>
  )
}

function TestList({
  title,
  tests,
  attempts,
}: {
  title: string
  tests: StudentAssessment[]
  attempts: AttemptSummary[]
}) {
  const { t } = useTranslation('tests')
  const facts = useFacts()
  if (tests.length === 0) return null
  return (
    <section className="tests-section">
      <h2>{title}</h2>
      <List label={title}>
        {tests.map((test) => {
          const best = bestResult(attempts, test.id)
          return (
            <ListItem
              key={test.id}
              start={<RowIcon name={test.kind === 'mock' ? 'mock' : 'practice'} />}
              title={<Link to={`/practice/tests/${test.id}`}>{test.title}</Link>}
              note={[
                facts.questions(test.questionCount),
                test.timeLimitMinutes !== null && facts.minutes(test.timeLimitMinutes),
              ]
                .filter(Boolean)
                .join(' · ')}
              end={
                best && (
                  <Badge tone={best.passed ? 'success' : 'neutral'}>
                    <span className="ui-visually-hidden">{t('best')} </span>
                    {best.score}/{best.maxScore}
                  </Badge>
                )
              }
            />
          )
        })}
      </List>
    </section>
  )
}

/** A republished test may have another number of questions, so shares are compared. */
function bestResult(attempts: AttemptSummary[], assessmentId: string) {
  return attempts
    .flatMap((attempt) =>
      attempt.assessmentId === assessmentId && attempt.result ? [attempt.result] : [],
    )
    .reduce<AttemptSummary['result']>(
      (best, result) =>
        best && best.score * result.maxScore >= result.score * best.maxScore ? best : result,
      null,
    )
}
