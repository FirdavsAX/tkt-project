import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Icon } from '../../app/icons'

export function BackLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link className="catalog-back" to={to}>
      <Icon name="back" />
      <span>{children}</span>
    </Link>
  )
}
