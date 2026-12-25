import type { Achievements } from '@exam-prep/contracts/learning-achievements'
import { useTranslation } from 'react-i18next'

const weekdays = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const

/** The last seven days as marks of an answer sheet: a filled one is a day that counted. */
export function Week({
  days,
  named = false,
}: {
  days: Achievements['streak']['week']
  named?: boolean
}) {
  const { t } = useTranslation('achievements')
  const value = days.filter(({ isCounted }) => isCounted).length
  return (
    <span className="week" role="img" aria-label={t('week', { value, total: days.length })}>
      {days.map(({ day, isCounted }) => (
        <span key={day} className="week-day">
          <span className="week-mark" data-counted={isCounted || undefined} />
          {named && t(`weekdays.${weekdays[new Date(day).getUTCDay()] ?? 'sun'}`)}
        </span>
      ))}
    </span>
  )
}
