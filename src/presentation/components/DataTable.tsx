import type { ReactNode } from 'react'
import { table, tableWrap, td, tdMessage, th, tr } from '../theme/styles'

export interface Column<R> {
  readonly key: string
  readonly header: string
  readonly render: (row: R) => ReactNode
  /** What the column sorts by; without it the header is plain text. A row with `undefined` always sorts last. */
  readonly sortValue?: (row: R) => string | number | undefined
}

export type SortDirection = 'asc' | 'desc'
export interface SortState {
  readonly key: string
  readonly direction: SortDirection
}

/** The next state when a header is clicked: ascending, then descending, then the order the rows came in. */
export function nextSort(current: SortState | undefined, key: string): SortState | undefined {
  if (current?.key !== key) return { key, direction: 'asc' }
  return current.direction === 'asc' ? { key, direction: 'desc' } : undefined
}

/** The rows in the chosen order (a copy); numbers by value, text by the user's language with digits in order. */
export function sortRows<R>(rows: readonly R[], columns: readonly Column<R>[], sort: SortState | undefined): readonly R[] {
  const value = columns.find((c) => c.key === sort?.key)?.sortValue
  if (!sort || !value) return rows
  const sign = sort.direction === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const x = value(a)
    const y = value(b)
    if (x === undefined || y === undefined) return x === y ? 0 : x === undefined ? 1 : -1
    if (typeof x === 'number' && typeof y === 'number') return sign * (x - y)
    return sign * String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: 'base' })
  })
}

interface Props<R> {
  caption: string
  columns: readonly Column<R>[]
  rows: readonly R[]
  rowKey: (row: R) => string
  empty: string
  /** The sort in force and how to change it; a column with `sortValue` gets a button in its header. */
  sort?: SortState | undefined
  onSort?: ((key: string) => void) | undefined
}

/** A real table with a caption and column headers; the empty message replaces the body. */
export default function DataTable<R>({ caption, columns, rows, rowKey, empty, sort, onSort }: Props<R>) {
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
              <th key={c.key} scope="col" className={th} aria-sort={c.sortValue && onSort ? (sort?.key === c.key ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none') : undefined}>
                {c.sortValue && onSort ? (
                  <button type="button" className="inline-flex cursor-pointer items-center gap-1 uppercase tracking-wide hover:text-aura-text" onClick={() => onSort(c.key)}>
                    {c.header}
                    <span aria-hidden="true" className={sort?.key === c.key ? 'text-aura-text' : 'opacity-40'}>
                      {sort?.key === c.key ? (sort.direction === 'asc' ? '↑' : '↓') : '↕'}
                    </span>
                  </button>
                ) : (
                  c.header
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sortRows(rows, columns, sort).map((r) => (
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
