import { PageMain, useFormatDate } from '@exam-prep/app-core'
import {
  Button,
  buttonClass,
  EmptyState,
  ErrorState,
  LoadingState,
  SuccessState,
} from '@exam-prep/ui/components'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { Icon } from '../../app/icons'
import { hasCode, type Session, useCardSession } from './api'
import { CardRun, type RunResult } from './CardRun'

/** Goes through one sitting of cards, without the menu. */
export function SessionPage() {
  const { t } = useTranslation('review')
  const { deckId } = useParams()
  const [round, setRound] = useState(0)
  const [ahead, setAhead] = useState(false)
  const query = useCardSession({ deckId, ahead, round })
  const title = query.data?.title ?? t('title')
  return (
    <PageMain title={title}>
      <div className="review-session">
        <div className="review-bar">
          <h1>{title}</h1>
          <Link
            className={`${buttonClass('quiet')} ui-button-icon`}
            to="/practice/cards"
            aria-label={t('leave')}
          >
            <Icon name="close" />
          </Link>
        </div>
        {query.data ? (
          <Sitting
            key={`${round} ${ahead}`}
            session={query.data}
            onContinue={() => setRound(round + 1)}
            onAhead={() => setAhead(true)}
          />
        ) : query.isError ? (
          <LoadError
            error={query.error}
            retrying={query.isFetching}
            onRetry={() => void query.refetch()}
          />
        ) : (
          <LoadingState />
        )}
      </div>
    </PageMain>
  )
}

function LoadError({
  error,
  retrying,
  onRetry,
}: {
  error: Error
  retrying: boolean
  onRetry: () => void
}) {
  const { t } = useTranslation('review')
  if (hasCode(error, 'access_required')) {
    return <EmptyState title={t('moduleClosed')} action={<BackLink />} />
  }
  if (hasCode(error, 'not_found')) {
    return <EmptyState title={t('deckGone')} action={<BackLink />} />
  }
  return <ErrorState onRetry={onRetry} retrying={retrying} />
}

function BackLink() {
  const { t } = useTranslation('review')
  return (
    <Link className={buttonClass()} to="/practice/cards">
      {t('back')}
    </Link>
  )
}

function Sitting({
  session,
  onContinue,
  onAhead,
}: {
  session: Session
  onContinue: () => void
  onAhead: () => void
}) {
  const { t } = useTranslation('review')
  const date = useFormatDate({ time: true })
  const [result, setResult] = useState<RunResult | null>(null)

  if (session.cards.length === 0) {
    return (
      <EmptyState
        title={t('nothingDue')}
        description={session.nextDueAt ? t('next', { date: date(session.nextDueAt) }) : undefined}
        action={
          <div className="review-actions">
            {session.nextDueAt && <Button onClick={onAhead}>{t('ahead')}</Button>}
            <BackLink />
          </div>
        }
      />
    )
  }
  if (!result) return <CardRun cards={session.cards} onFinish={setResult} />
  return (
    <Finish>
      <SuccessState
        title={result.count > 0 ? t('finished', { count: result.count }) : t('finishedNone')}
        description={
          result.nextDueAt ? t('finishedNext', { date: date(result.nextDueAt) }) : undefined
        }
        action={
          <div className="review-actions">
            {session.left > 0 && (
              <Button variant="primary" onClick={onContinue}>
                {t('continue')}
              </Button>
            )}
            <BackLink />
          </div>
        }
      />
    </Finish>
  )
}

/** Takes the focus, because the rating button that had it is gone. */
function Finish({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => root.current?.focus(), [])
  return (
    <div className="review-finish" ref={root} tabIndex={-1}>
      {children}
    </div>
  )
}
