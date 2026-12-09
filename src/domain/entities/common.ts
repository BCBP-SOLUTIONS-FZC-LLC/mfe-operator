/** An integer >= 1 carried by every versioned document and sent back on every write. */
export type RecordVersion = number
/** An opaque paging cursor. */
export type Cursor = string

export interface Page<T> {
  readonly items: readonly T[]
  readonly nextCursor?: Cursor
}
