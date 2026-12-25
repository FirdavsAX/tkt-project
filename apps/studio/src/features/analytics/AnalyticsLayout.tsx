import { analyticsPeriods } from '@exam-prep/contracts/analytics'
import { SelectField } from '@exam-prep/ui/components'
import { useTranslation } from 'react-i18next'
import { NavLink, Outlet, useSearchParams } from 'react-router'
import { useDays } from './api'
import './analytics.css'

export function AnalyticsLayout() {
  const { t } = useTranslation('analytics')
  const [, setParams] = useSearchParams()
  const days = useDays()
  const search = `?days=${days}`
  return (
    <div className="analytics">
      <header className="analytics-header">
        <h1>{t('title')}</h1>
        <SelectField
          label={t('period.label')}
          value={days}
          onChange={({ target }) =>
            setParams((params) => {
              params.set('days', target.value)
              return params
            })
          }
        >
          {analyticsPeriods.map((value) => (
            <option key={value} value={value}>
              {t('period.days', { days: value })}
            </option>
          ))}
        </SelectField>
      </header>
      <nav className="ui-tabs" aria-label={t('pages.label')}>
        <NavLink to={{ pathname: '/analytics', search }} end>
          {t('pages.overview')}
        </NavLink>
        <NavLink to={{ pathname: '/analytics/questions', search }}>{t('pages.questions')}</NavLink>
      </nav>
      <Outlet />
    </div>
  )
}
