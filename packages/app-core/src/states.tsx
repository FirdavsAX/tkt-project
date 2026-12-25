import { buttonClass, EmptyState, ErrorState } from '@exam-prep/ui/components'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useRouteError } from 'react-router'
import { reportError } from './error-reports'

export function NotFound() {
  const { t } = useTranslation('app')
  return (
    <EmptyState
      title={t('notFoundTitle')}
      description={t('notFoundDescription')}
      action={
        <Link className={buttonClass()} to="/">
          {t('goHome')}
        </Link>
      }
    />
  )
}

export function Forbidden() {
  const { t } = useTranslation('app')
  return <EmptyState title={t('forbiddenTitle')} description={t('forbiddenDescription')} />
}

export function ComingSoon() {
  const { t } = useTranslation('app')
  return <EmptyState title={t('comingSoonTitle')} description={t('comingSoonDescription')} />
}

export function SignedOut() {
  const { t } = useTranslation('app')
  return <EmptyState title={t('signedOutTitle')} description={t('signedOutDescription')} />
}

/** Shown when a screen throws while it renders. */
export function RouteCrash() {
  const { t } = useTranslation('app')
  const error = useRouteError()
  useEffect(() => reportError(error), [error])
  return (
    <ErrorState
      title={t('crashTitle')}
      description={t('crashDescription')}
      onRetry={() => window.location.reload()}
    />
  )
}
