// Response → domain value. A failed check is a MappingError (a failed load).
import type { z } from 'zod'
import type { Page } from '../../domain/entities/common'
import type { Department } from '../../domain/entities/department'
import { PLAN_FIELDS, TRIAL_PROFILE_FIELDS, type Plan, type TrialProfile, type TrialProfileKey } from '../../domain/entities/plan'
import type { FlagOverrides, Member, Tenant } from '../../domain/entities/tenant'
import { departmentDto, departmentListDto, flagsDto, membersDto, planDto, planListDto, tenantAfterFlagsDto, tenantListDto, trialProfileDto } from './dto'

export class MappingError extends Error {
  override readonly name = 'MappingError'
  readonly path: string
  constructor(path: string, message: string) {
    super(`unexpected answer from the service: ${path || 'body'} ${message}`)
    this.path = path
  }
}

export function read<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  const r = schema.safeParse(data)
  if (!r.success) {
    const issue = r.error.issues[0]! // a failed parse always has an issue
    throw new MappingError(issue.path.join('.'), issue.message)
  }
  return r.data
}

const page = <T>(items: readonly T[], next: string | null | undefined): Page<T> => (next ? { items, nextCursor: next } : { items })

export function toTenantPage(data: unknown): Page<Tenant> {
  const d = read(tenantListDto, data)
  return page(
    d.items.map((t): Tenant => ({ id: t.id, slug: t.slug, name: t.name, plan: t.plan, status: t.status, createdAt: t.created_at, ...(t.ownerless_since ? { ownerlessSince: t.ownerless_since } : {}) })),
    d.next_cursor,
  )
}

export function toFlags(data: unknown): FlagOverrides {
  const d = read(flagsDto, data)
  return { tenantId: d.tenant_id, flags: d.feature_flags, recordVersion: d.record_version, ...(d.updated_at ? { updatedAt: d.updated_at } : {}) }
}

export function toFlagsFromTenant(data: unknown): FlagOverrides {
  const d = read(tenantAfterFlagsDto, data)
  return { tenantId: d.id, flags: d.feature_flags, recordVersion: d.record_version, ...(d.updated_at ? { updatedAt: d.updated_at } : {}) }
}

export function toMemberPage(data: unknown): Page<Member> {
  const d = read(membersDto, data)
  return page(d.items.map((m): Member => ({ userId: m.user_id, roles: m.roles ?? [] })), d.next_cursor)
}

const toDepartmentFrom = (d: z.output<typeof departmentDto>): Department => ({
  id: d.id, code: d.code, name: d.name, isSystem: d.is_system, isActive: d.is_active, recordVersion: d.record_version,
})
export const toDepartment = (data: unknown): Department => toDepartmentFrom(read(departmentDto, data))
export const toDepartments = (data: unknown): readonly Department[] => read(departmentListDto, data).items.map(toDepartmentFrom)

/** Absent and null are the same: "unlimited" on a plan, "inherit" on a profile. */
function pick(source: Record<string, unknown>, fields: readonly { key: string }[]): Record<string, string | number | boolean | null> {
  return Object.fromEntries(fields.map((f) => [f.key, (source[f.key] ?? null) as string | number | boolean | null]))
}

function toProfile(key: TrialProfileKey, d: z.output<typeof trialProfileDto>): TrialProfile {
  return { key, values: pick(d, TRIAL_PROFILE_FIELDS), recordVersion: d.record_version }
}
export const toTrialProfile = (key: TrialProfileKey, data: unknown): TrialProfile => toProfile(key, read(trialProfileDto, data))

const EDITABLE_PROFILES: readonly TrialProfileKey[] = ['trial_specific', 'reduced_plan']

function toPlanFrom(d: z.output<typeof planDto>): Plan {
  const profiles = d.trial_profiles ?? {}
  return {
    code: d.code,
    values: pick(d, PLAN_FIELDS),
    featureSet: d.feature_set ?? {},
    trialProfiles: EDITABLE_PROFILES.flatMap((k) => (profiles[k] ? [toProfile(k, profiles[k])] : [])),
    recordVersion: d.record_version,
  }
}
export const toPlan = (data: unknown): Plan => toPlanFrom(read(planDto, data))
export const toPlans = (data: unknown): readonly Plan[] => read(planListDto, data).items.map(toPlanFrom)
