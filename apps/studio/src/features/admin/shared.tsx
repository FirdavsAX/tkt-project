import { useTranslation } from 'react-i18next'
import { NavLink } from 'react-router'
import './admin.css'

/** Every query here starts with it, so one change refreshes everything it may have touched. */
export const adminKey = 'admin'

export function toQuery(values: Record<string, string | number | undefined>) {
  const query = new URLSearchParams()
  for (const [name, value] of Object.entries(values)) {
    if (value !== undefined && value !== '') query.set(name, String(value))
  }
  return query.toString()
}

export function AdminTabs() {
  const { t } = useTranslation('admin')
  return (
    <nav className="ui-tabs admin-tabs" aria-label={t('tabs.label')}>
      <NavLink to="/admin" end>
        {t('tabs.users')}
      </NavLink>
      <NavLink to="/admin/audit">{t('tabs.audit')}</NavLink>
    </nav>
  )
}
