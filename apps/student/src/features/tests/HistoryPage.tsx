import { LoadMore, QueryContent } from '@exam-prep/app-core'
import { buttonClass, EmptyState, List } from '@exam-prep/ui/components'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { BackLink } from '../catalog/BackLink'
import { AttemptRow } from './AttemptRow'
import { useHistory } from './api'

export function HistoryPage() {
  const { t } = useTranslation('tests')
  const history = useHistory()
  return (
    <div className="tests">
      <BackLink to="/practice">{t('title')}</BackLink>
      <h1>{t('history')}</h1>
      <QueryContent query={history}>
        {({ pages }) => {
          // A new attempt moves the pages, so one row can come twice.
          const attempts = new Map(
            pages.flatMap((page) => page.attempts).map((attempt) => [attempt.id, attempt]),
          )
          if (attempts.size === 0) {
            return (
              <EmptyState
                title={t('historyEmpty')}
                action={
                  <Link className={buttonClass('primary')} to="/practice">
                    {t('toTests')}
                  </Link>
                }
              />
            )
          }
          return (
            <>
              <List label={t('history')}>
                {[...attempts.values()].map((attempt) => (
                  <AttemptRow key={attempt.id} attempt={attempt} named />
                ))}
              </List>
              <LoadMore query={history} />
            </>
          )
        }}
      </QueryContent>
    </div>
  )
}
