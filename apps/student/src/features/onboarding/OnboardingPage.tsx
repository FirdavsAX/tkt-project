import { LanguageField, PageMain, useApi, useReturnPath, useUser } from '@exam-prep/app-core'
import { notificationSettingsSchema } from '@exam-prep/contracts/notifications'
import { Button, CheckboxField, LoadingState, Notice } from '@exam-prep/ui/components'
import { useMutation, useQuery } from '@tanstack/react-query'
import { type FormEvent, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { Icon } from '../../app/icons'
import { finishOnboarding } from './finished'
import { askWriteAccess } from './write-access'
import './onboarding.css'

const settingsPath = '/v1/operations/notification-settings'

export function OnboardingPage() {
  const { t } = useTranslation('onboarding')
  const { id, name } = useUser()
  const api = useApi()
  const navigate = useNavigate()
  const returnTo = useReturnPath()
  const [agreed, setAgreed] = useState(false)

  // Telegram may have asked already, while the Mini App opened.
  const settings = useQuery({
    queryKey: ['notification-settings'],
    queryFn: ({ signal }) => api(notificationSettingsSchema, settingsPath, { signal }),
  })
  const alreadyAllowed = settings.data?.botAllowed === true

  function finish() {
    finishOnboarding(id)
    void navigate(returnTo, { replace: true })
  }

  const title = name ? t('welcomeTitle', { name }) : t('welcomeTitleNoName')
  return (
    <PageMain title={title}>
      <div className="onboarding">
        {agreed ? (
          <BotStep waiting={settings.isPending} skip={alreadyAllowed} onDone={finish} />
        ) : (
          <WelcomeStep title={title} onAgree={() => setAgreed(true)} />
        )}
      </div>
    </PageMain>
  )
}

function WelcomeStep({ title, onAgree }: { title: string; onAgree: () => void }) {
  const { t } = useTranslation('onboarding')
  const [checked, setChecked] = useState(false)
  const [missing, setMissing] = useState(false)

  function submit(event: FormEvent) {
    event.preventDefault()
    if (checked) onAgree()
    else setMissing(true)
  }

  return (
    <form className="onboarding-step" onSubmit={submit} noValidate>
      <h1>{title}</h1>
      <LanguageField />
      <ul className="onboarding-facts">
        {(['order', 'mistakes'] as const).map((fact) => (
          <li key={fact}>
            <Icon name="check" />
            {t(fact)}
          </li>
        ))}
      </ul>
      {/* A draft: a lawyer approves the final text before the pilot (docs/open-questions.md). */}
      <section className="onboarding-data">
        <h2>{t('dataTitle')}</h2>
        <p>{t('data')}</p>
        <CheckboxField
          label={t('agree')}
          required
          checked={checked}
          error={missing ? t('agreeMissing') : undefined}
          onChange={(event) => {
            setChecked(event.target.checked)
            setMissing(false)
          }}
        />
      </section>
      <Button variant="primary" type="submit">
        {t('continue')}
      </Button>
    </form>
  )
}

/** The button that had focus is gone, so the new step takes it. */
function focusHeading(heading: HTMLHeadingElement | null) {
  heading?.focus()
}

type BotStepProps = { waiting: boolean; skip: boolean; onDone: () => void }

function BotStep({ waiting, skip, onDone }: BotStepProps) {
  const { t } = useTranslation('onboarding')
  const api = useApi()
  const allow = useMutation({
    mutationFn: async () => {
      if (!(await askWriteAccess())) return
      await api(notificationSettingsSchema, settingsPath, {
        method: 'PUT',
        body: { botAllowed: true },
      })
    },
    onSuccess: onDone,
  })

  useEffect(() => {
    if (skip) onDone()
  }, [skip, onDone])

  if (waiting || skip) return <LoadingState />
  return (
    <div className="onboarding-step">
      <h1 ref={focusHeading} tabIndex={-1}>
        {t('botTitle')}
      </h1>
      <p>{t('botDescription')}</p>
      {allow.isError && (
        <Notice tone="danger" announce>
          {t('botFailed')}
        </Notice>
      )}
      <Button variant="primary" loading={allow.isPending} onClick={() => allow.mutate()}>
        {t('allow')}
      </Button>
      <Button disabled={allow.isPending} onClick={onDone}>
        {t('notNow')}
      </Button>
    </div>
  )
}
