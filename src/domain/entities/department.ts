import type { RecordVersion } from './common'

export interface Department {
  readonly id: string
  readonly code: string
  readonly name: string
  readonly isSystem: boolean
  readonly isActive: boolean
  readonly recordVersion: RecordVersion
}
