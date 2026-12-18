// Pure rules: `{ ok: true, request }` or `{ ok: false, failure }`. They enforce only what the UI knows;
// the services re-check everything (LLD §7.3). `code` and `is_system` never go in an update body.
import type { RecordVersion } from '../entities/common'
import type { Department } from '../entities/department'
import { FLAG_KEYS, OWNER_ROLE, type FlagChoice, type FlagOverrides, type Member, type Tenant } from '../entities/tenant'
import type { TenantQuery } from '../repositories/ports'
import { PLAN_FIELDS, READ_ONLY_PROFILES, TRIAL_PROFILE_FIELDS, type FieldDescriptor, type Plan, type PlanValue, type TrialProfile } from '../entities/plan'

export type Planned<R, F extends string> = { readonly ok: true; readonly request: R } | { readonly ok: false; readonly failure: F; readonly at?: string }
const ok = <R>(request: R): { ok: true; request: R } => ({ ok: true, request })
const refuse = <F extends string>(failure: F, at?: string): { ok: false; failure: F; at?: string } => (at === undefined ? { ok: false, failure } : { ok: false, failure, at })

const validVersion = (v: RecordVersion | undefined): v is RecordVersion => Number.isInteger(v) && (v as number) >= 1

// ── Tenant directory ──
export const MAX_QUERY_LENGTH = 100
export interface TenantQueryInput { q?: string; status?: string; plan?: string; ownerless?: boolean; cursor?: string; limit?: number }
export function planTenantQuery(input: TenantQueryInput): Planned<TenantQuery, 'q-too-long'> {
  const q = input.q?.trim()
  if (q && q.length > MAX_QUERY_LENGTH) return refuse('q-too-long')
  const out: TenantQuery = { limit: Math.min(100, Math.max(1, Math.trunc(input.limit ?? 50))) }
  if (q) out.q = q
  if (input.status) out.status = input.status
  if (input.plan) out.plan = input.plan
  if (input.ownerless) out.ownerless = true
  if (input.cursor) out.cursor = input.cursor
  return ok(out)
}

// ── O16 restart a generation run (W-8) ──
export const TICKET_MAX = 128
export const REASON_MAX = 512
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export interface RematerialiseInput { tenantId: string | undefined; generationId: string; ticketRef: string; reason: string }
export interface RematerialiseRequest { tenantId: string; generationId: string; ticketRef: string; reason?: string }
export type RematerialiseFailure = 'no-tenant' | 'bad-id' | 'bad-ticket' | 'bad-reason'
/** Every field that fails, so a form can mark them all at once. */
export function rematerialiseFailures(input: RematerialiseInput): RematerialiseFailure[] {
  const out: RematerialiseFailure[] = []
  if (!input.tenantId) out.push('no-tenant')
  if (!UUID.test(input.generationId.trim())) out.push('bad-id')
  const ticket = input.ticketRef.trim().length
  if (ticket < 1 || ticket > TICKET_MAX) out.push('bad-ticket')
  if (input.reason.trim().length > REASON_MAX) out.push('bad-reason')
  return out
}

/** Trims every field; the generation id is a UUID, the ticket 1–128 characters, the reason at most 512 (optional). */
export function planRematerialise(input: RematerialiseInput): Planned<RematerialiseRequest, RematerialiseFailure> {
  const [first] = rematerialiseFailures(input)
  if (first || !input.tenantId) return refuse(first ?? 'no-tenant')
  const reason = input.reason.trim()
  return ok({ tenantId: input.tenantId, generationId: input.generationId.trim(), ticketRef: input.ticketRef.trim(), ...(reason ? { reason } : {}) })
}

// ── O3 feature flags ──
export const choiceOf = (value: unknown): FlagChoice => (value === true ? 'on' : value === false ? 'off' : 'inherit')

export interface FlagSaveRequest { readonly feature_flags: Readonly<Record<string, boolean>>; readonly record_version: RecordVersion }
export function planFlagSave(current: FlagOverrides, choices: Readonly<Record<string, FlagChoice>>): Planned<FlagSaveRequest, 'version-missing' | 'unknown-flag' | 'no-change'> {
  if (!validVersion(current.recordVersion)) return refuse('version-missing')
  const allowed: readonly string[] = FLAG_KEYS
  const unknown = Object.keys(choices).find((k) => !allowed.includes(k))
  if (unknown) return refuse('unknown-flag', unknown)
  const changed = FLAG_KEYS.some((k) => (choices[k] ?? choiceOf(current.flags[k])) !== choiceOf(current.flags[k]))
  if (!changed) return refuse('no-change')
  const flags: Record<string, boolean> = {}
  for (const k of FLAG_KEYS) {
    const c = choices[k] ?? choiceOf(current.flags[k])
    if (c !== 'inherit') flags[k] = c === 'on'
  }
  return ok({ feature_flags: flags, record_version: current.recordVersion })
}

// ── O1 departments ──
export function planDepartmentCreate(input: { code: string; name: string }): Planned<{ code: string; name: string }, 'code-required' | 'name-required'> {
  const code = input.code.trim()
  const name = input.name.trim()
  if (!code) return refuse('code-required', 'code')
  if (!name) return refuse('name-required', 'name')
  return ok({ code, name })
}

export function planDepartmentRename(d: Department, name: string): Planned<{ name: string; record_version: RecordVersion }, 'system-name-immutable' | 'name-required' | 'no-change'> {
  if (d.isSystem) return refuse('system-name-immutable')
  const next = name.trim()
  if (!next) return refuse('name-required', 'name')
  if (next === d.name) return refuse('no-change')
  return ok({ name: next, record_version: d.recordVersion })
}

export function planDepartmentRetire(d: Department): Planned<{ is_active: false; record_version: RecordVersion }, 'system-cannot-be-retired' | 'no-change'> {
  if (d.isSystem) return refuse('system-cannot-be-retired')
  if (!d.isActive) return refuse('no-change')
  return ok({ is_active: false, record_version: d.recordVersion })
}

export function planDepartmentRestore(d: Department): Planned<{ is_active: true; record_version: RecordVersion }, 'no-change'> {
  if (d.isActive) return refuse('no-change')
  return ok({ is_active: true, record_version: d.recordVersion })
}

// ── O2 plans ──
type Draft = Readonly<Record<string, PlanValue | null>>
type PatchFailure = 'version-missing' | 'no-change' | 'invalid-value'

function diff(fields: readonly FieldDescriptor[], current: Draft, draft: Draft): Planned<Record<string, PlanValue | null>, 'invalid-value' | 'no-change'> {
  const out: Record<string, PlanValue | null> = {}
  for (const f of fields) {
    if (!(f.key in draft) || draft[f.key] === current[f.key]) continue
    const v = draft[f.key]
    if (v === null) {
      if (!f.nullable) return refuse('invalid-value', f.key)
    } else if (f.type === 'int') {
      if (typeof v !== 'number' || !Number.isInteger(v) || v < (f.min ?? 0)) return refuse('invalid-value', f.key)
    } else if (f.type === 'bool') {
      if (typeof v !== 'boolean') return refuse('invalid-value', f.key)
    } else if (f.type === 'enum') {
      if (typeof v !== 'string' || !f.options?.includes(v)) return refuse('invalid-value', f.key)
    } else if (typeof v !== 'string' || !v.trim()) return refuse('invalid-value', f.key)
    out[f.key] = v
  }
  return Object.keys(out).length === 0 ? refuse('no-change') : ok(out)
}

export type VersionedPatch = Readonly<Record<string, PlanValue | null>> & { readonly record_version: RecordVersion }

export function planPlanPatch(plan: Plan, draft: Draft): Planned<VersionedPatch, PatchFailure> {
  if (!validVersion(plan.recordVersion)) return refuse('version-missing')
  const d = diff(PLAN_FIELDS, plan.values, draft)
  return d.ok ? ok({ ...d.request, record_version: plan.recordVersion }) : d
}

export function planTrialProfilePatch(profile: Pick<TrialProfile, 'key' | 'values' | 'recordVersion'> | { key: string; values: Draft; recordVersion: RecordVersion }, draft: Draft): Planned<VersionedPatch, PatchFailure | 'profile-not-editable'> {
  if ((READ_ONLY_PROFILES as readonly string[]).includes(profile.key)) return refuse('profile-not-editable')
  if (!validVersion(profile.recordVersion)) return refuse('version-missing')
  const d = diff(TRIAL_PROFILE_FIELDS, profile.values, draft)
  return d.ok ? ok({ ...d.request, record_version: profile.recordVersion }) : d
}

// ── O4 reassign owner ──
export interface ReassignInput { tenant: Tenant | undefined; members: readonly Member[]; userId: string | undefined }
export function planOwnerReassign(i: ReassignInput): Planned<{ tenantId: string; userId: string }, 'tenant-unidentified' | 'tenant-not-ownerless' | 'member-required' | 'already-owner'> {
  if (!i.tenant) return refuse('tenant-unidentified')
  if (!i.tenant.ownerlessSince) return refuse('tenant-not-ownerless')
  if (!i.userId) return refuse('member-required')
  const member = i.members.find((m) => m.userId === i.userId)
  if (member?.roles.includes(OWNER_ROLE)) return refuse('already-owner')
  return ok({ tenantId: i.tenant.id, userId: i.userId })
}
