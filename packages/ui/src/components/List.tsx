import type { ReactNode } from 'react'

export function List({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <ul className="ui-list" aria-label={label}>
      {children}
    </ul>
  )
}

type ListItemProps = {
  /** A router link here makes the whole row open it. */
  title: ReactNode
  note?: ReactNode
  /** Decorative or short, for example an icon or a progress ring. */
  start?: ReactNode
  /** A state or an action. */
  end?: ReactNode
}

export function ListItem({ title, note, start, end }: ListItemProps) {
  return (
    <li className="ui-list-item">
      {start}
      <div className="ui-list-text">
        <span className="ui-list-title">{title}</span>
        {note && <span className="ui-list-note">{note}</span>}
      </div>
      {end && <div className="ui-list-end">{end}</div>}
    </li>
  )
}
