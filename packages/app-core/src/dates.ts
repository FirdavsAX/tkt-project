import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

/** Formats the API's dates in the chosen language and this device's time zone. */
export function useFormatDate({ time = false } = {}): (date: string) => string {
  const { language } = useTranslation().i18n
  return useMemo(() => {
    const timeStyle = time ? ('short' as const) : undefined
    // Browsers have no month names for Uzbek in Latin script. Russian digits, 31.12.2026, suit both.
    const format =
      language === 'en'
        ? new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle })
        : new Intl.DateTimeFormat('ru', { dateStyle: 'short', timeStyle })
    return (date) => format.format(new Date(date))
  }, [language, time])
}
