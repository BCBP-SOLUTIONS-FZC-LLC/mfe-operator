import type { RecordVersion } from './common'

/** `plan` and `status` are shown as sent: their value lists are unconfirmed (LLD §18 #13). */
export interface Tenant {
  readonly id: string
  readonly slug: string
  readonly name: string
  readonly plan: string
  readonly status: string
  readonly ownerlessSince?: string
  readonly createdAt: string
}

export const FLAG_KEYS = ['sso_enabled', 'custom_branding', 'require_mfa_all_users'] as const
export type FlagKey = (typeof FLAG_KEYS)[number]
/** `inherit` means no override is sent for the key (omission semantics: LLD §18 #5, unconfirmed). */
export type FlagChoice = 'inherit' | 'on' | 'off'
export type FlagValue = string | number | boolean

export interface FlagOverrides {
  readonly tenantId: string
  readonly flags: Readonly<Record<string, FlagValue>>
  readonly recordVersion: RecordVersion
  readonly updatedAt?: string
}

export interface Member {
  readonly userId: string
  readonly roles: readonly string[]
}

export const OWNER_ROLE = 'tenant_owner'
