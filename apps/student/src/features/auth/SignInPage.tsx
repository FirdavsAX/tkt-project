import { type IdentitySession, LanguageField, PageMain, useSignIn } from '@exam-prep/app-core'
import { brand } from '@exam-prep/ui/brand'
import { Button, ErrorState, LoadingState, Notice } from '@exam-prep/ui/components'
import { useTranslation } from 'react-i18next'
import { Navigate } from 'react-router'
import { Icon } from '../../app/icons'
import { telegramInitData } from '../../app/telegram'
import { DeviceLimit } from './DeviceLimit'
import './auth.css'

type SignInPageProps = { session: IdentitySession; openPage?: (url: string) => void }

export function SignInPage({ session, openPage }: SignInPageProps) {
  const { t } = useTranslation('auth')
  const initData = telegramInitData()
  const { step, returnTo, signIn, resume, replaceDevice } = useSignIn({
    session,
    initData,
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
      case 'device_limit':
        return <DeviceLimit {...step} onReplace={(deviceId) => void replaceDevice(deviceId)} />
      case 'paused':
        return (
          <>
            <h1>{t('pausedTitle')}</h1>
            <p className="auth-text">{t('pausedDescription')}</p>
            <Button variant="primary" onClick={resume}>
              {t('continueHere')}
            </Button>
          </>
        )
      default: {
        const invalid = step.name === 'invalid'
        return (
          <>
            <p className="auth-brand">
              <Icon name="brand" />
              {brand.name}
            </p>
            <h1>{t('title')}</h1>
            {invalid && (
              <Notice tone="danger" title={t('invalidTitle')} announce>
                {t(initData ? 'reopenDescription' : 'invalidDescription')}
              </Notice>
            )}
            {!invalid && <p className="auth-text">{t('description')}</p>}
            {/* The same launch data would be refused again. */}
            {!(invalid && initData) && (
              <Button variant="primary" onClick={signIn}>
                {t('signIn')}
              </Button>
            )}
            <LanguageField />
          </>
        )
      }
    }
  }

  return (
    <PageMain title={t('title')}>
      <div className="auth">{content()}</div>
    </PageMain>
  )
}
