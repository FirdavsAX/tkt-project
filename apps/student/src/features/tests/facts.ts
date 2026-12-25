import { useFormatDate } from '@exam-prep/app-core'
import type { AttemptSummary } from '@exam-prep/contracts/assessment-attempts'
import { useTranslation } from 'react-i18next'

type Target = Pick<AttemptSummary, 'passScore' | 'passPercent'>

const isToday = (date: string) => new Date(date).toDateString() === new Date().toDateString()

/** The short texts that several screens show about a test. */
export function useFacts() {
  const { t, i18n } = useTranslation('tests')
  const dateTime = useFormatDate({ time: true })
  const clock = new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-GB' : 'ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
  })
  return {
    dateTime,
    /** The day is left out when it is today. */
    time: (date: string) => (isToday(date) ? clock.format(new Date(date)) : dateTime(date)),
    questions: (count: number) => t('questions', { count }),
    minutes: (count: number) => t('minutes', { count }),
    target: ({ passScore, passPercent }: Target, maxScore: number) => {
      if (passScore !== null) return `${passScore}/${maxScore}`
      return passPercent === null ? null : `${passPercent}%`
    },
    spent: ({ startedAt, closedAt }: Pick<AttemptSummary, 'startedAt' | 'closedAt'>) => {
      if (closedAt === null) return null
      const minutes = (Date.parse(closedAt) - Date.parse(startedAt)) / 60_000
      return minutes < 1 ? t('underMinute') : t('minutes', { count: Math.round(minutes) })
    },
  }
}

/** How many more correct answers the target takes. 0 when it was reached. */
export function pointsMissing({ passScore, passPercent }: Target, score: number, maxScore: number) {
  const needed = passScore ?? Math.ceil(((passPercent ?? 0) * maxScore) / 100)
  return Math.max(0, needed - score)
}
