import { describe, expect, it } from '@rstest/core'
import { ACTIONS, RESOURCES } from '../../src/domain/events/operator-events'
import type { Department } from '../../src/domain/entities/department'
import type { Plan } from '../../src/domain/entities/plan'
import type { FlagOverrides, Tenant } from '../../src/domain/entities/tenant'
import {
  choiceOf, planDepartmentCreate, planDepartmentRename, planDepartmentRestore, planDepartmentRetire, planFlagSave,
  planOwnerReassign, planPlanPatch, planTenantQuery, planTrialProfilePatch,
} from '../../src/domain/rules/operator-rules'

const dept = (o: Partial<Department> = {}): Department => ({ id: 'd1', code: 'LEGAL', name: 'Legal', isSystem: false, isActive: true, recordVersion: 3, ...o })
const flags = (f: FlagOverrides['flags'] = {}, v = 7): FlagOverrides => ({ tenantId: 't1', flags: f, recordVersion: v })
const tenant = (o: Partial<Tenant> = {}): Tenant => ({ id: 't1', slug: 'acme', name: 'Acme', plan: 'pro', status: 'active', ownerlessSince: '2026-12-01T00:00:00Z', createdAt: '2026-01-01T00:00:00Z', ...o })
const plan = (o: Partial<Plan> = {}): Plan => ({
  code: 'pro', recordVersion: 4, featureSet: {}, trialProfiles: [],
  values: { display_name: 'Pro', tender_limit: null, api_rate_limit_rps: 10, model_tier: 'basic', sso_enabled: false, custom_branding: 'none' },
  ...o,
})

describe('telemetry vocabulary', () => {
  it('lists the actions and resources of the LLD', () => {
    expect(ACTIONS).toHaveLength(8)
    expect(RESOURCES).toEqual(['tenants', 'flags', 'members', 'departments', 'plans'])
  })
})

describe('planTenantQuery', () => {
  it('refuses a query over 100 characters', () => {
    expect(planTenantQuery({ q: 'x'.repeat(101) })).toEqual({ ok: false, failure: 'q-too-long' })
  })
  it('defaults and clamps the limit and keeps only set filters', () => {
    expect(planTenantQuery({})).toEqual({ ok: true, request: { limit: 50 } })
    expect(planTenantQuery({ limit: 500 })).toMatchObject({ request: { limit: 100 } })
    expect(planTenantQuery({ limit: 0 })).toMatchObject({ request: { limit: 1 } })
    expect(planTenantQuery({ q: ' acme ', status: 'active', plan: 'pro', ownerless: true, cursor: 'c' })).toEqual({
      ok: true, request: { limit: 50, q: 'acme', status: 'active', plan: 'pro', ownerless: true, cursor: 'c' },
    })
  })
})

describe('planFlagSave', () => {
  it('maps choices to booleans and omits inherit, with the current version', () => {
    const r = planFlagSave(flags({ sso_enabled: true }), { sso_enabled: 'off', require_mfa_all_users: 'on' })
    expect(r).toEqual({ ok: true, request: { feature_flags: { sso_enabled: false, require_mfa_all_users: true }, record_version: 7 } })
  })
  it('clears an override when it is set back to inherit', () => {
    const r = planFlagSave(flags({ sso_enabled: true, require_mfa_all_users: false }), { sso_enabled: 'inherit' })
    expect(r).toEqual({ ok: true, request: { feature_flags: { require_mfa_all_users: false }, record_version: 7 } })
  })
  it('refuses no change, an unknown key and a missing version', () => {
    expect(planFlagSave(flags({ sso_enabled: true }), { sso_enabled: 'on' })).toEqual({ ok: false, failure: 'no-change' })
    expect(planFlagSave(flags(), {})).toEqual({ ok: false, failure: 'no-change' })
    expect(planFlagSave(flags(), { beta: 'on' })).toEqual({ ok: false, failure: 'unknown-flag', at: 'beta' })
    expect(planFlagSave(flags({}, 0), { sso_enabled: 'on' })).toEqual({ ok: false, failure: 'version-missing' })
  })
  it('reads choices from stored values', () => {
    expect([choiceOf(true), choiceOf(false), choiceOf('x'), choiceOf(undefined)]).toEqual(['on', 'off', 'inherit', 'inherit'])
  })
})

describe('departments', () => {
  it('creates with trimmed code and name, refusing blanks', () => {
    expect(planDepartmentCreate({ code: ' HR ', name: ' People ' })).toEqual({ ok: true, request: { code: 'HR', name: 'People' } })
    expect(planDepartmentCreate({ code: ' ', name: 'x' })).toEqual({ ok: false, failure: 'code-required', at: 'code' })
    expect(planDepartmentCreate({ code: 'x', name: ' ' })).toEqual({ ok: false, failure: 'name-required', at: 'name' })
  })
  it('renames, never a system department, blank or unchanged name', () => {
    expect(planDepartmentRename(dept(), ' Law ')).toEqual({ ok: true, request: { name: 'Law', record_version: 3 } })
    expect(planDepartmentRename(dept({ isSystem: true }), 'Law')).toEqual({ ok: false, failure: 'system-name-immutable' })
    expect(planDepartmentRename(dept(), ' ')).toEqual({ ok: false, failure: 'name-required', at: 'name' })
    expect(planDepartmentRename(dept(), 'Legal')).toEqual({ ok: false, failure: 'no-change' })
  })
  it('retires and restores, never retiring a system department', () => {
    expect(planDepartmentRetire(dept())).toEqual({ ok: true, request: { is_active: false, record_version: 3 } })
    expect(planDepartmentRetire(dept({ isSystem: true }))).toEqual({ ok: false, failure: 'system-cannot-be-retired' })
    expect(planDepartmentRetire(dept({ isActive: false }))).toEqual({ ok: false, failure: 'no-change' })
    expect(planDepartmentRestore(dept({ isActive: false }))).toEqual({ ok: true, request: { is_active: true, record_version: 3 } })
    expect(planDepartmentRestore(dept())).toEqual({ ok: false, failure: 'no-change' })
  })
})

describe('planPlanPatch', () => {
  it('sends changed fields only, with the version', () => {
    expect(planPlanPatch(plan(), { api_rate_limit_rps: 20, display_name: 'Pro' })).toEqual({ ok: true, request: { api_rate_limit_rps: 20, record_version: 4 } })
  })
  it('allows null (unlimited) on nullable fields only', () => {
    expect(planPlanPatch(plan({ values: { tender_limit: 5 } }), { tender_limit: null })).toMatchObject({ ok: true })
    expect(planPlanPatch(plan(), { api_rate_limit_rps: null })).toEqual({ ok: false, failure: 'invalid-value', at: 'api_rate_limit_rps' })
  })
  it('validates ints, minimums, enums, booleans and text', () => {
    const bad = (draft: Record<string, never>) => planPlanPatch(plan(), draft as never)
    expect(bad({ api_rate_limit_rps: 0 as never })).toMatchObject({ failure: 'invalid-value' })
    expect(bad({ api_rate_limit_rps: 1.5 as never })).toMatchObject({ failure: 'invalid-value' })
    expect(bad({ api_rate_limit_rps: '3' as never })).toMatchObject({ failure: 'invalid-value' })
    expect(bad({ model_tier: 'gold' as never })).toMatchObject({ failure: 'invalid-value' })
    expect(bad({ model_tier: 3 as never })).toMatchObject({ failure: 'invalid-value' })
    expect(bad({ sso_enabled: 'yes' as never })).toMatchObject({ failure: 'invalid-value' })
    expect(bad({ display_name: ' ' as never })).toMatchObject({ failure: 'invalid-value' })
    expect(bad({ display_name: 4 as never })).toMatchObject({ failure: 'invalid-value' })
    expect(planPlanPatch(plan(), { model_tier: 'premium', sso_enabled: true, display_name: 'Pro+' })).toMatchObject({ ok: true })
  })
  it('refuses no change and a missing version', () => {
    expect(planPlanPatch(plan(), {})).toEqual({ ok: false, failure: 'no-change' })
    expect(planPlanPatch(plan({ recordVersion: 0 }), { api_rate_limit_rps: 2 })).toEqual({ ok: false, failure: 'version-missing' })
  })
})

describe('planTrialProfilePatch', () => {
  const profile = { key: 'trial_specific', values: { tender_limit: 2, api_rate_limit_rps: null }, recordVersion: 2 }
  it('sends null to inherit the plan and a value to override', () => {
    expect(planTrialProfilePatch(profile, { tender_limit: null, api_rate_limit_rps: 5 })).toEqual({ ok: true, request: { tender_limit: null, api_rate_limit_rps: 5, record_version: 2 } })
  })
  it('ignores fields a profile does not have', () => {
    expect(planTrialProfilePatch(profile, { sso_enabled: true })).toEqual({ ok: false, failure: 'no-change' })
  })
  it('refuses full_plan and custom, a missing version and a bad value', () => {
    expect(planTrialProfilePatch({ ...profile, key: 'full_plan' }, { tender_limit: 1 })).toEqual({ ok: false, failure: 'profile-not-editable' })
    expect(planTrialProfilePatch({ ...profile, key: 'custom' }, { tender_limit: 1 })).toEqual({ ok: false, failure: 'profile-not-editable' })
    expect(planTrialProfilePatch({ ...profile, recordVersion: 0 }, { tender_limit: 1 })).toEqual({ ok: false, failure: 'version-missing' })
    expect(planTrialProfilePatch(profile, { api_rate_limit_rps: 0 })).toEqual({ ok: false, failure: 'invalid-value', at: 'api_rate_limit_rps' })
  })
})

describe('planOwnerReassign', () => {
  const members = [{ userId: 'u1', roles: ['tenant_admin'] }, { userId: 'u2', roles: ['tenant_owner'] }]
  it('plans the call for an active member of an ownerless tenant', () => {
    expect(planOwnerReassign({ tenant: tenant(), members, userId: 'u1' })).toEqual({ ok: true, request: { tenantId: 't1', userId: 'u1' } })
  })
  it('accepts a pasted ID of a member not yet loaded; the service decides', () => {
    expect(planOwnerReassign({ tenant: tenant(), members, userId: 'u9' })).toMatchObject({ ok: true })
  })
  it('refuses in the order written', () => {
    expect(planOwnerReassign({ tenant: undefined, members, userId: 'u1' })).toEqual({ ok: false, failure: 'tenant-unidentified' })
    expect(planOwnerReassign({ tenant: tenant({ ownerlessSince: undefined }), members, userId: 'u1' })).toEqual({ ok: false, failure: 'tenant-not-ownerless' })
    expect(planOwnerReassign({ tenant: tenant(), members, userId: undefined })).toEqual({ ok: false, failure: 'member-required' })
    expect(planOwnerReassign({ tenant: tenant(), members, userId: 'u2' })).toEqual({ ok: false, failure: 'already-owner' })
  })
})
