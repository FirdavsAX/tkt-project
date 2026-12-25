import { Icon } from '@exam-prep/ui/components'
import type { ReactNode } from 'react'
import { Link } from 'react-router'

export function BackLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link className="catalog-back" to={to}>
      <Icon name="arrow" />
      <span>{children}</span>
    </Link>
  )
}
