import type { ReactNode } from 'react'

export type BadgeTone = 'neutral' | 'muted' | 'success' | 'warning' | 'danger'

/**
 * The state of a thing in one or two words. `neutral` draws an empty mark and the others a filled
 * one, so a draft that becomes published is seen without reading. `muted` is for what is over.
 * Use one per item, for its state only.
 */
export function Badge({ tone = 'neutral', children }: { tone?: BadgeTone; children: ReactNode }) {
  return (
    <span className="ui-badge" data-tone={tone}>
      {children}
    </span>
  )
}
