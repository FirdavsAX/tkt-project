import { Icon } from '@exam-prep/ui/components'
import type { CSSProperties, ReactNode } from 'react'
import { Link } from 'react-router'

export function Rows({ children }: { children: ReactNode }) {
  return <ol className="catalog-rows">{children}</ol>
}

/** The whole row is one link. Rows of a list appear one after another. */
export function ListRow({
  to,
  index,
  current = false,
  leading,
  children,
}: {
  to: string
  index: number
  current?: boolean
  leading?: ReactNode
  children: ReactNode
}) {
  return (
    <li style={{ '--row': Math.min(index, 7) } as CSSProperties}>
      <Link className="catalog-row" to={to} data-current={current || undefined}>
        {leading}
        <span className="catalog-row-body">{children}</span>
        <Icon name="arrow" />
      </Link>
    </li>
  )
}
