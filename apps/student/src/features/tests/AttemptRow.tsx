import type { AttemptSummary } from '@exam-prep/contracts/assessment-attempts'
import { Badge, ListItem } from '@exam-prep/ui/components'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useFacts } from './facts'
import { attemptPath } from './steps'

/** `named` is for lists that mix several tests. */
export function AttemptRow({ attempt, named }: { attempt: AttemptSummary; named: boolean }) {
  const { t } = useTranslation('tests')
  const { dateTime, spent } = useFacts()
  const { result } = attempt
  const date = dateTime(attempt.startedAt)
  return (
    <ListItem
      title={<Link to={attemptPath(attempt)}>{named ? attempt.title : date}</Link>}
      note={[named && date, spent(attempt)].filter(Boolean).join(' · ')}
      end={
        result ? (
          <Badge tone={result.passed ? 'success' : 'neutral'}>
            {result.score}/{result.maxScore}
            {result.passed && <span className="ui-visually-hidden">, {t('reached')}</span>}
          </Badge>
        ) : (
          <Badge tone="warning">{t('inProgress')}</Badge>
        )
      }
    />
  )
}
