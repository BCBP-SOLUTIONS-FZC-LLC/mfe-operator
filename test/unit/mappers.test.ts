import { describe, expect, it } from '@rstest/core'
import { MappingError, toFlagsFromTenant, toPlan, toTenantPage, toDepartments } from '../../src/infrastructure/api/mappers'
import { readOptions, withSignal } from '../../src/infrastructure/api/scope'
import * as f from '../contract/fixtures'

describe('mappers', () => {
  it('reads a tenant that has no owner problem and no next page', () => {
    const page = toTenantPage({ items: [{ ...f.tenantRow, ownerless_since: null }] })
    expect(page.items[0]).not.toHaveProperty('ownerlessSince')
    expect(page).not.toHaveProperty('nextCursor')
  })

  it('reads the flags of a tenant answer without an update time', () => {
    expect(toFlagsFromTenant({ id: 't', feature_flags: {}, record_version: 2 })).toEqual({ tenantId: 't', flags: {}, recordVersion: 2 })
  })

  it('reads a plan with no profiles and no feature set, and a missing limit as unlimited', () => {
    const bare: Record<string, unknown> = { ...f.plan }
    for (const k of ['trial_profiles', 'feature_set', 'tender_limit']) delete bare[k]
    const plan = toPlan(bare)
    expect(plan.trialProfiles).toEqual([])
    expect(plan.featureSet).toEqual({})
    expect(plan.values.tender_limit).toBeNull()
    expect(toPlan({ ...bare, trial_profiles: null, feature_set: null }).trialProfiles).toEqual([])
  })

  it('skips a profile the plan does not list', () => {
    const plan = toPlan({ ...f.plan, trial_profiles: { reduced_plan: f.plan.trial_profiles.reduced_plan } })
    expect(plan.trialProfiles.map((p) => p.key)).toEqual(['reduced_plan'])
  })

  it('fails with the path of the first bad field, or the body when it is not an object', () => {
    expect(() => toDepartments({ items: [{ id: 1 }] })).toThrow(MappingError)
    expect(() => toDepartments(null)).toThrow(/body/)
    try {
      toDepartments({ items: [{ ...f.department, record_version: 0 }] })
    } catch (e) {
      expect((e as MappingError).path).toBe('items.0.record_version')
    }
  })
})

describe('request options', () => {
  it('passes a signal only when there is one', () => {
    const signal = new AbortController().signal
    expect(withSignal()).toEqual({})
    expect(withSignal(signal)).toEqual({ signal })
    expect(readOptions(signal, true)).toEqual({ signal, dedupe: false })
    expect(readOptions()).toEqual({})
  })
})
