import { useTranslation } from 'react-i18next'
import { NavLink, Outlet } from 'react-router'

const pages = [
  { path: '/sales', label: 'requests' },
  { path: '/sales/products', label: 'products' },
  { path: '/sales/promo-codes', label: 'promoCodes' },
  { path: '/sales/settings', label: 'settings' },
] as const

export function SalesLayout() {
  const { t } = useTranslation('sales')
  return (
    <div className="sales-stack">
      <h1>{t('title')}</h1>
      <nav className="sales-tabs" aria-label={t('pages.label')}>
        {pages.map(({ path, label }) => (
          <NavLink className="sales-tab" key={path} to={path} end>
            {t(`pages.${label}`)}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  )
}
