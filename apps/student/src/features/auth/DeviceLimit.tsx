import type { SignInStep } from '@exam-prep/app-core'
import { Button, Notice } from '@exam-prep/ui/components'
import { type FormEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'

type DeviceLimitProps = Omit<Extract<SignInStep, { name: 'device_limit' }>, 'name'> & {
  onReplace: (deviceId: string) => void
}

/** The student is at the device limit and chooses which device this one replaces. */
export function DeviceLimit({ list, replacing, error, onReplace }: DeviceLimitProps) {
  const { t, i18n } = useTranslation('auth')
  const [chosen, setChosen] = useState<string | null>(null)
  const [missing, setMissing] = useState(false)
  const { devices, limits } = list
  const exhausted = limits?.replacementsLeft === 0 || error === 'device_replacement_limit'
  // Browsers have no month names for Uzbek in Latin script. Russian digits, 31.12.2026, suit both.
  const dates =
    i18n.language === 'en'
      ? new Intl.DateTimeFormat('en', { dateStyle: 'medium' })
      : new Intl.DateTimeFormat('ru', { dateStyle: 'short' })
  const formatDate = (date: string) => dates.format(new Date(date))

  function submit(event: FormEvent) {
    event.preventDefault()
    setMissing(chosen === null)
    if (chosen && !replacing) onReplace(chosen)
  }

  const describe = (device: (typeof devices)[number]) => (
    <span className="auth-device-text">
      <span>{device.label ?? t('unknownDevice')}</span>
      <span className="auth-device-date">
        {t('lastSeen', { date: formatDate(device.lastSeenAt) })}
      </span>
    </span>
  )

  if (exhausted) {
    return (
      <>
        <h1>{t('limitTitle')}</h1>
        <Notice tone="warning" title={t('noReplacementsTitle')} announce>
          {t('noReplacements')}
          {limits?.nextReplacementAt && (
            <p className="auth-text">
              {t('nextReplacement', { date: formatDate(limits.nextReplacementAt) })}
            </p>
          )}
        </Notice>
        <ul className="auth-devices">
          {devices.map((device) => (
            <li className="auth-device" key={device.id}>
              {describe(device)}
            </li>
          ))}
        </ul>
      </>
    )
  }

  return (
    <form className="auth-form" onSubmit={submit}>
      <h1>{t('limitTitle')}</h1>
      <p className="auth-text">{t('limitDescription')}</p>
      <fieldset className="auth-devices" disabled={replacing}>
        <legend>{t('devices')}</legend>
        {devices.map((device) => (
          <label className="auth-device" key={device.id}>
            <input
              type="radio"
              name="device"
              checked={chosen === device.id}
              onChange={() => {
                setChosen(device.id)
                setMissing(false)
              }}
            />
            {describe(device)}
          </label>
        ))}
      </fieldset>
      {limits && (
        <p className="auth-text">{t('replacementsLeft', { left: limits.replacementsLeft })}</p>
      )}
      {(missing || error) && (
        <Notice tone="danger" announce>
          {t(missing ? 'chooseDevice' : 'replaceFailed')}
        </Notice>
      )}
      <Button variant="primary" type="submit" loading={replacing}>
        {t('replace')}
      </Button>
    </form>
  )
}
