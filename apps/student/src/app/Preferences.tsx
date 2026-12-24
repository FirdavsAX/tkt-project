import { LanguageField, ThemeField } from '@exam-prep/app-core'
import { useTranslation } from 'react-i18next'

/** The profile section until its feature exists. */
export function Preferences() {
  const { t } = useTranslation('shell')
  return (
    <>
      <h1>{t('sections.profile')}</h1>
      <div className="preferences">
        <LanguageField />
        <ThemeField />
      </div>
    </>
  )
}
