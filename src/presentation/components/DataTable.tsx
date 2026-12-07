import type { ReactNode } from 'react'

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
  if (rows.length === 0) return <p role="status">{empty}</p>
  return (
    <div className="overflow-x-auto">
      <table className="table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col">
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={rowKey(r)}>
              {columns.map((c) => (
                <td key={c.key}>{c.render(r)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
