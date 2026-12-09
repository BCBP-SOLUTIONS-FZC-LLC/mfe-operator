import type { ReactNode } from 'react'
import { table, tableWrap, td, tdMessage, th, tr } from '../theme/styles'

export interface Column<R> {
  readonly key: string
  readonly header: string
  readonly render: (row: R) => ReactNode
}

interface Props<R> {
  caption: string
  columns: readonly Column<R>[]
  rows: readonly R[]
  rowKey: (row: R) => string
  empty: string
}

/** A real table with a caption and column headers; the empty message replaces the body. */
export default function DataTable<R>({ caption, columns, rows, rowKey, empty }: Props<R>) {
  if (rows.length === 0)
    return (
      <p role="status" className={`${tableWrap} ${tdMessage}`}>
        {empty}
      </p>
    )
  return (
    <div className={tableWrap}>
      <table className={table}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={th}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={rowKey(r)} className={tr}>
              {columns.map((c) => (
                <td key={c.key} className={td}>{c.render(r)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
