import { type ReactNode, useId } from 'react'
import { Icon } from './Icon'

export type Column<Row> = {
  id: string
  header: ReactNode
  cell: (row: Row) => ReactNode
  align?: 'start' | 'end'
  sortable?: boolean
  /** Names the row for screen readers. */
  rowHeader?: boolean
}

export type Sort = { columnId: string; direction: 'ascending' | 'descending' }

type TableProps<Row> = {
  caption: string
  /** For screen readers only, when the page title already says the same. */
  captionHidden?: boolean
  columns: Column<Row>[]
  rows: Row[]
  rowKey: (row: Row) => string
  /** The caller sorts the rows, usually on the server. */
  sort?: Sort | undefined
  onSortChange?: (sort: Sort) => void
}

export function Table<Row>({
  caption,
  captionHidden = false,
  columns,
  rows,
  rowKey,
  sort,
  onSortChange,
}: TableProps<Row>) {
  const captionId = useId()
  return (
    <TableScroll labelledBy={captionId}>
      <table className="ui-table">
        <caption id={captionId}>
          {captionHidden ? <span className="ui-visually-hidden">{caption}</span> : caption}
        </caption>
        <thead>
          <tr>
            {columns.map((column) => {
              const direction = sort?.columnId === column.id ? sort.direction : undefined
              return (
                <th
                  key={column.id}
                  scope="col"
                  data-align={column.align}
                  aria-sort={column.sortable ? (direction ?? 'none') : undefined}
                >
                  {column.sortable ? (
                    <button
                      type="button"
                      className="ui-table-sort"
                      onClick={() =>
                        onSortChange?.({
                          columnId: column.id,
                          direction: direction === 'ascending' ? 'descending' : 'ascending',
                        })
                      }
                    >
                      {column.header}
                      <Icon name="arrow" />
                    </button>
                  ) : (
                    column.header
                  )}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)}>
              {columns.map((column) =>
                column.rowHeader ? (
                  <th key={column.id} scope="row" data-align={column.align}>
                    {column.cell(row)}
                  </th>
                ) : (
                  <td key={column.id} data-align={column.align}>
                    {column.cell(row)}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </TableScroll>
  )
}

/** Keeps a wide table inside the page. Focusable, so the keyboard can scroll it too. */
export function TableScroll({
  label,
  labelledBy,
  children,
}: {
  label?: string
  labelledBy?: string
  children: ReactNode
}) {
  return (
    <section
      className="ui-table-scroll"
      aria-label={label}
      aria-labelledby={labelledBy}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable area must be reachable by keyboard
      tabIndex={0}
    >
      {children}
    </section>
  )
}
