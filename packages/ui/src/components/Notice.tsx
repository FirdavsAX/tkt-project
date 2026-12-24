import type { ReactNode } from 'react'
import { Icon } from './Icon'

export type Tone = 'info' | 'success' | 'warning' | 'danger'

type NoticeProps = {
  tone?: Tone
  title?: string
  children?: ReactNode
  /** Set when the notice appears in answer to an action, so screen readers read it at once. */
  announce?: boolean
}

export function Notice({ tone = 'info', title, children, announce = false }: NoticeProps) {
  return (
    <div className="ui-notice" data-tone={tone} role={announce ? 'alert' : undefined}>
      <Icon name={tone} />
      <div className="ui-notice-content">
        {title && <p className="ui-notice-title">{title}</p>}
        {children}
      </div>
    </div>
  )
}
