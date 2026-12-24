import { brand } from '@exam-prep/ui/brand'
import { type ReactNode, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router'

const mainId = 'main'

export function SkipLink() {
  const { t } = useTranslation('app')
  return (
    <a className="app-skip-link" href={`#${mainId}`}>
      {t('skipToContent')}
    </a>
  )
}

/**
 * The page's `<main>`, so screens render only their content, starting with an `<h1>`.
 * It names the browser tab and moves focus to the new page, which a full page load would do itself.
 */
export function PageMain({ title, children }: { title?: string | undefined; children: ReactNode }) {
  const main = useRef<HTMLElement>(null)
  const { pathname } = useLocation()
  const shownPath = useRef(pathname)

  useEffect(() => {
    document.title = title ? `${title} · ${brand.name}` : brand.name
  }, [title])

  useEffect(() => {
    if (shownPath.current === pathname) return
    shownPath.current = pathname
    main.current?.focus({ preventScroll: true })
  }, [pathname])

  return (
    <main className="app-main" id={mainId} ref={main} tabIndex={-1}>
      {children}
    </main>
  )
}
