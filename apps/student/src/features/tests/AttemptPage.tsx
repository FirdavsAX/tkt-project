import { ApiError, PageMain } from '@exam-prep/app-core'
import type { OpenAttempt } from '@exam-prep/contracts/assessment-attempts'
import {
  Button,
  buttonClass,
  Dialog,
  EmptyState,
  ErrorState,
  IconButton,
  LoadingState,
  Matching,
  MultipleChoice,
  Notice,
} from '@exam-prep/ui/components'
import { type CSSProperties, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { createAnswerSync } from './answer-sync'
import {
  type LoadedAttempt,
  useAttempt,
  useErrorText,
  useSaveAnswers,
  useSubmitAttempt,
} from './api'
import { formatClock, useSecondsLeft } from './clock'
import { useFacts } from './facts'
import { QuestionReport } from './QuestionReport'
import { contentLang, type Step, stepNumbers, stepsOf, toOptions } from './steps'

const resultPollMs = 2000
/** The timer changes its look and is read out at these many minutes. */
const warnMinutes = [5, 1]

type OpenQuestion = OpenAttempt['questions'][number]
type Answers = Readonly<Record<string, string | undefined>>

export function AttemptPage() {
  const { t } = useTranslation('tests')
  const { attemptId = '' } = useParams()
  // The time is over or the answers are in. Only the server can say what the result is.
  const [settling, setSettling] = useState(false)
  const query = useAttempt(attemptId, { refetchInterval: settling ? resultPollMs : false })
  const { data, error } = query

  if (data && data.attempt.status !== 'in_progress') {
    return <Navigate to={`/practice/results/${attemptId}`} replace />
  }
  // Access can end during an attempt. It may be finished, but its result does not open.
  const refused = error instanceof ApiError && (error.status === 404 || error.status === 403)
  if (data?.attempt.status === 'in_progress' && !(refused && settling)) {
    return (
      <Taking
        key={attemptId}
        attempt={data.attempt}
        receivedAt={data.receivedAt}
        settling={settling}
        failing={query.failureCount > 0}
        onSettle={() => {
          setSettling(true)
          void query.refetch()
        }}
      />
    )
  }
  return (
    <PageMain title={t('title')}>
      <h1 className="ui-visually-hidden">{t('title')}</h1>
      {refused ? (
        <EmptyState
          title={t(error.status === 404 ? 'notFound' : 'closed')}
          action={
            <Link className={buttonClass()} to="/practice">
              {t('toTests')}
            </Link>
          }
        />
      ) : query.isError ? (
        <ErrorState onRetry={() => void query.refetch()} retrying={query.isFetching} />
      ) : (
        <LoadingState />
      )}
    </PageMain>
  )
}

type TakingProps = {
  attempt: OpenAttempt
  receivedAt: LoadedAttempt['receivedAt']
  settling: boolean
  failing: boolean
  onSettle: () => void
}

function Taking({ attempt, receivedAt, settling, failing, onSettle }: TakingProps) {
  const { t } = useTranslation('tests')
  const navigate = useNavigate()
  const { id, questions, deadlineAt, serverTime } = attempt
  const save = useSaveAnswers(id)
  const [sync] = useState(() => createAnswerSync({ attemptId: id, questions, save }))
  const {
    chosen,
    unsent,
    failing: offline,
    closed,
  } = useSyncExternalStore(sync.subscribe, sync.getState)
  useEffect(() => sync.start(), [sync])

  const answers: Answers = Object.fromEntries(
    questions.map((question) => [
      question.id,
      chosen[question.id] ?? question.selectedOptionKey ?? undefined,
    ]),
  )
  const steps = stepsOf(questions)
  const isDone = (step: Step<OpenQuestion>) => step.questions.every((item) => answers[item.id])
  const [index, setIndex] = useState(() => {
    const next = steps.findIndex((step) => !isDone(step))
    return next === -1 ? steps.length - 1 : next
  })
  const [dialog, setDialog] = useState<'map' | 'finish' | 'exit' | null>(null)
  const submit = useSubmitAttempt(id, sync.flush)

  const left = useSecondsLeft({ deadlineAt, serverTime, receivedAt })
  const over = left === 0 || closed || submit.isSuccess
  const settle = useRef(onSettle)
  useEffect(() => {
    settle.current = onSettle
  })
  useEffect(() => {
    if (over) settle.current()
  }, [over])

  const step = steps[index]
  const unanswered = questions.filter((question) => !answers[question.id]).length
  const isLast = index === steps.length - 1
  const exitPath = `/practice?module=${attempt.moduleId}`

  function go(to: number) {
    setDialog(null)
    setIndex(to)
    window.scrollTo(0, 0)
  }
  function exit() {
    // Without a deadline and with every answer sent, nothing is lost by leaving.
    if (deadlineAt === null && unsent === 0) void navigate(exitPath)
    else setDialog('exit')
  }

  if (over || settling) {
    return (
      <PageMain title={attempt.title}>
        <h1>{attempt.title}</h1>
        <LoadingState title={t(left === 0 ? 'timeOver' : 'counting')} />
        {failing && <Notice tone="warning">{t('resultWaits')}</Notice>}
      </PageMain>
    )
  }
  return (
    <div className="attempt">
      <header className="attempt-bar">
        <IconButton icon="close" label={t('exit.open')} onClick={exit} />
        <h1 className="attempt-title">{attempt.title}</h1>
        {left !== null && <Timer left={left} />}
        <div
          className="attempt-progress"
          style={{ '--share': (questions.length - unanswered) / questions.length } as CSSProperties}
        />
      </header>
      <PageMain title={attempt.title}>
        {offline && (
          <Notice tone="warning" announce title={t('offline.title')}>
            {t(deadlineAt === null ? 'offline.saved' : 'offline.savedUntil')}
          </Notice>
        )}
        {step && (
          <StepView
            // A new step is a new screen: it takes the focus and plays its entrance.
            key={step.key}
            step={step}
            total={questions.length}
            answers={answers}
            onAnswer={sync.choose}
          />
        )}
      </PageMain>
      <nav className="attempt-steps" aria-label={t('steps')}>
        <Button disabled={index === 0} onClick={() => go(index - 1)}>
          {t('previous')}
        </Button>
        <Button variant="quiet" aria-haspopup="dialog" onClick={() => setDialog('map')}>
          <span className="ui-visually-hidden">{t('map.open')} </span>
          {step && stepNumbers(step)} / {questions.length}
        </Button>
        <Button variant="primary" onClick={() => (isLast ? setDialog('finish') : go(index + 1))}>
          {t(isLast ? 'finish.open' : 'next')}
        </Button>
      </nav>

      <Dialog
        open={dialog === 'map'}
        title={t('map.title')}
        onClose={() => setDialog(null)}
        actions={<Button onClick={() => setDialog('finish')}>{t('finish.open')}</Button>}
      >
        <p className="tests-note">
          {t('map.answered', { answered: questions.length - unanswered, total: questions.length })}
        </p>
        <ol className="attempt-map">
          {questions.map((question, position) => {
            const target = steps.findIndex((item) => item.questions.includes(question))
            const answered = answers[question.id] !== undefined
            return (
              <li key={question.id}>
                <button
                  type="button"
                  data-answered={answered || undefined}
                  aria-current={target === index ? 'step' : undefined}
                  aria-label={t(answered ? 'map.done' : 'map.empty', { number: position + 1 })}
                  onClick={() => go(target)}
                >
                  {position + 1}
                </button>
              </li>
            )
          })}
        </ol>
      </Dialog>
      <FinishDialog
        open={dialog === 'finish'}
        unanswered={unanswered}
        submit={submit}
        onClose={() => {
          setDialog(null)
          // A request on its way still decides what happens next.
          if (!submit.isPending) submit.reset()
        }}
        onShowEmpty={() => go(steps.findIndex((item) => !isDone(item)))}
      />
      <ExitDialog
        open={dialog === 'exit'}
        deadlineAt={deadlineAt}
        unsent={unsent}
        onClose={() => setDialog(null)}
        onExit={() => void navigate(exitPath)}
      />
    </div>
  )
}

function Timer({ left }: { left: number }) {
  const { t } = useTranslation('tests')
  const minutes = warnMinutes.findLast((limit) => left <= limit * 60)
  return (
    <>
      <span className="attempt-timer" role="timer" data-low={minutes !== undefined || undefined}>
        <span className="ui-visually-hidden">{t('timeLeft')} </span>
        {formatClock(left)}
      </span>
      <span className="ui-visually-hidden" role="status">
        {minutes !== undefined && t('minutesLeft', { count: minutes })}
      </span>
    </>
  )
}

function StepView({
  step,
  total,
  answers,
  onAnswer,
}: {
  step: Step<OpenQuestion>
  total: number
  answers: Answers
  onAnswer: (questionId: string, optionKey: string) => void
}) {
  const { t } = useTranslation('tests')
  const section = useRef<HTMLElement>(null)
  useEffect(() => section.current?.focus({ preventScroll: true }), [])
  const [first] = step.questions
  const label = t('questionOf', { number: stepNumbers(step), total })
  return (
    <section className="attempt-step" aria-label={label} ref={section} tabIndex={-1}>
      {first.type === 'matching' ? (
        <Matching
          instructions={first.instruction ?? ''}
          options={toOptions(first.options)}
          questions={step.questions}
          value={answers}
          onChange={onAnswer}
          startNumber={step.start}
          contentLang={contentLang}
        />
      ) : (
        <>
          {first.instruction && <p lang={contentLang}>{first.instruction}</p>}
          <MultipleChoice
            prompt={first.prompt}
            options={toOptions(first.options)}
            value={answers[first.id] ?? null}
            onChange={(key) => onAnswer(first.id, key)}
            number={step.start}
            contentLang={contentLang}
          />
        </>
      )}
      <QuestionReport step={step} />
    </section>
  )
}

function FinishDialog({
  open,
  unanswered,
  submit,
  onClose,
  onShowEmpty,
}: {
  open: boolean
  unanswered: number
  submit: ReturnType<typeof useSubmitAttempt>
  onClose: () => void
  onShowEmpty: () => void
}) {
  const { t } = useTranslation('tests')
  const errorText = useErrorText()
  return (
    <Dialog
      open={open}
      title={t('finish.title')}
      onClose={onClose}
      actions={
        <>
          {unanswered > 0 && (
            <Button disabled={submit.isPending} onClick={onShowEmpty}>
              {t('finish.showEmpty')}
            </Button>
          )}
          <Button variant="primary" loading={submit.isPending} onClick={() => submit.mutate()}>
            {t('finish.submit')}
          </Button>
        </>
      }
    >
      <p className="tests-text">
        {unanswered > 0 ? t('finish.unanswered', { count: unanswered }) : t('finish.complete')}
      </p>
      {submit.error && (
        <Notice tone="danger" announce>
          {errorText(submit.error)}
        </Notice>
      )}
    </Dialog>
  )
}

function ExitDialog({
  open,
  deadlineAt,
  unsent,
  onClose,
  onExit,
}: {
  open: boolean
  deadlineAt: string | null
  unsent: number
  onClose: () => void
  onExit: () => void
}) {
  const { t } = useTranslation('tests')
  const { time } = useFacts()
  return (
    <Dialog
      open={open}
      title={t('exit.title')}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onExit}>{t('exit.submit')}</Button>
          <Button variant="primary" onClick={onClose}>
            {t('exit.stay')}
          </Button>
        </>
      }
    >
      <p className="tests-text">
        {deadlineAt ? t('exit.timed', { time: time(deadlineAt) }) : t('exit.untimed')}
      </p>
      {unsent > 0 && <Notice tone="warning">{t('exit.unsent', { count: unsent })}</Notice>}
    </Dialog>
  )
}
