import { type IdentitySession, LanguageField, PageMain, useSignIn } from '@exam-prep/app-core'
import { brand } from '@exam-prep/ui/brand'
import { Button, EmptyState, ErrorState, LoadingState, Notice } from '@exam-prep/ui/components'
import { useTranslation } from 'react-i18next'
import { Navigate } from 'react-router'
import './auth.css'

type SignInPageProps = { session: IdentitySession; openPage?: (url: string) => void }

export function SignInPage({ session, openPage }: SignInPageProps) {
  const { t } = useTranslation('auth')
  const { step, returnTo, signIn } = useSignIn({
    session,
    staffOnly: true,
    ...(openPage && { openPage }),
  })

  function content() {
    switch (step.name) {
      case 'signed_in':
        return <Navigate to={returnTo} replace />
      case 'working':
        return <LoadingState />
      case 'failed':
        return <ErrorState onRetry={step.retry} />
      case 'refused':
        return (
          <EmptyState
            title={t('refusedTitle')}
            description={t('refusedDescription')}
            action={<Button onClick={signIn}>{t('otherAccount')}</Button>}
          />
        )
      default:
        return (
          <>
            <p className="auth-brand">{brand.name}</p>
            <h1>{t('title')}</h1>
            {step.name === 'invalid' ? (
              <Notice tone="danger" title={t('invalidTitle')} announce>
                {t('invalidDescription')}
              </Notice>
            ) : (
              <p className="auth-text">{t('description')}</p>
            )}
            <Button variant="primary" onClick={signIn}>
              {t('signIn')}
            </Button>
            <LanguageField />
          </>
        )
    }
  }

  return (
    <PageMain title={t('title')}>
      <div className="auth">{content()}</div>
    </PageMain>
  )
}
