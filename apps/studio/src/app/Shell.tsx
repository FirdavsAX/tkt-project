import {
  Forbidden,
  LanguageField,
  PageMain,
  SkipLink,
  sectionAt,
  ThemeField,
  useUser,
} from '@exam-prep/app-core'
import { brand } from '@exam-prep/ui/brand'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router'
import { allowed, sections, staffRoles } from './sections'

const groups = [undefined, 'content', 'admin'] as const

export function Shell() {
  const { t } = useTranslation('shell')
  const user = useUser()
  const section = sectionAt(sections, useLocation().pathname)
  const visible = sections.filter(({ roles }) => allowed(roles, user.roles))
  const nav = useRef<HTMLElement>(null)
  const canOpen = allowed(section?.roles ?? staffRoles, user.roles)

  // On a phone the menu is one row, and the current section may be outside of it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: another section moves the mark
  useEffect(() => {
    const current = nav.current?.querySelector<HTMLElement>('[aria-current="page"]')
    if (nav.current && current) nav.current.scrollLeft = current.offsetLeft - 16
  }, [section?.path])

  return (
    <div className="shell">
      <SkipLink />
      <div className="shell-side">
        <span className="shell-brand">{brand.name}</span>
        {visible.length > 0 && (
          <nav className="shell-nav" ref={nav} aria-label={t('menu')}>
            {groups.map((group) => {
              const items = visible.filter((item) => item.group === group)
              if (items.length === 0) return null
              return (
                <div key={group ?? 'general'}>
                  {group && <p className="shell-group">{t(`groups.${group}`)}</p>}
                  <ul>
                    {items.map(({ path, label }) => (
                      <li key={path}>
                        <NavLink className="shell-link" to={path} end={path === '/'}>
                          {t(`sections.${label}`)}
                        </NavLink>
                      </li>
                    ))}
                  </ul>
                </div>
              )
            })}
          </nav>
        )}
        <details className="shell-account">
          <summary>{user.name || t('account')}</summary>
          <div>
            <LanguageField />
            <ThemeField />
          </div>
        </details>
      </div>
      <PageMain title={canOpen && section ? t(`sections.${section.label}`) : undefined}>
        {canOpen ? <Outlet /> : <Forbidden />}
      </PageMain>
      <ScrollRestoration />
    </div>
  )
}
