import { PageMain, SkipLink, sectionAt } from '@exam-prep/app-core'
import { brand } from '@exam-prep/ui/brand'
import { useTranslation } from 'react-i18next'
import { NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router'
import { Icon } from './icons'
import { sections } from './sections'

/** Tabs sit at the bottom on a phone, at the top on a tablet and at the side on a wide screen. */
export function Shell() {
  const { t } = useTranslation('shell')
  const section = sectionAt(sections, useLocation().pathname)
  return (
    <div className="shell">
      <SkipLink />
      <nav className="shell-nav" aria-label={t('menu')}>
        <span className="shell-brand">
          <Icon name="brand" />
          {brand.name}
        </span>
        <ul className="shell-tabs">
          {sections.map(({ path, label, icon }) => (
            <li key={path}>
              <NavLink className="shell-tab" to={path} end={path === '/'}>
                <Icon name={icon} />
                {t(`sections.${label}`)}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <PageMain title={section && t(`sections.${section.label}`)}>
        <Outlet />
      </PageMain>
      <ScrollRestoration />
    </div>
  )
}
