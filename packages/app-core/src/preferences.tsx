import { SelectField, useToast } from '@exam-prep/ui/components'
import { type Language, languages } from '@exam-prep/ui/i18n'
import { useQueryClient } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { sessionKey, type User, useServices } from './session'
import { type Theme, themes } from './theme'

export function LanguageField() {
  const { t, i18n } = useTranslation('app')
  const { source } = useServices()
  const queryClient = useQueryClient()
  const showToast = useToast()

  const change = async (language: Language) => {
    queryClient.setQueryData<User | null>(sessionKey, (user) => user && { ...user, language })
    await i18n.changeLanguage(language)
    try {
      await source.saveLanguage?.(language)
    } catch {
      showToast(i18n.t('languageNotSaved', { ns: 'app' }), 'danger')
    }
  }

  return (
    <SelectField
      label={t('language')}
      value={i18n.language}
      onChange={(event) => change(event.target.value as Language)}
    >
      {languages.map((language) => (
        <option key={language} value={language} lang={language}>
          {t(`languages.${language}`)}
        </option>
      ))}
    </SelectField>
  )
}

export function ThemeField() {
  const { t } = useTranslation('app')
  const { theme } = useServices()
  const value = useSyncExternalStore(theme.subscribe, theme.get)
  return (
    <SelectField
      label={t('theme')}
      value={value}
      onChange={(event) => theme.set(event.target.value as Theme)}
    >
      {themes.map((name) => (
        <option key={name} value={name}>
          {t(`themes.${name}`)}
        </option>
      ))}
    </SelectField>
  )
}
