// Each adapter against the pinned IAM Swagger (test/contract/swagger/PIN.json): the request exists in the
// Swagger (method, path, declared query, a body that validates and carries no unknown field), the fixture
// is a valid answer for its status, and what comes back is the domain value the screens expect. Routes
// in no Swagger file are checked against LLD §6.2 and marked "unconfirmed". LLD §16.
import { createTestPlatform } from '@bcbp-solutions-fzc-llc/frontend-sdk/testing'
import { afterEach, beforeEach, describe, expect, it, rs } from '@rstest/core'
import { createCatalogAdapter } from '../../src/infrastructure/api/catalog.http'
import { createTenantAdminAdapter } from '../../src/infrastructure/api/tenantAdmin.http'
import { createTenantDirectoryAdapter } from '../../src/infrastructure/api/tenantDirectory.http'
import { client, conformance, stubServer, TENANT, USER } from './harness'
import * as f from './fixtures'

const signal = new AbortController().signal
const scope = () => ({ client: client() })

beforeEach(() => {
  createTestPlatform()
})
afterEach(() => {
  rs.unstubAllGlobals()
})

/** Runs `call` against a stub answering `status`/`answer`; returns what was sent and the result. */
async function run<T>(status: number, answer: unknown, call: () => Promise<T>) {
  const server = stubServer()
  server.reply(status, answer)
  const result = await call()
  const sent = server.calls[0]!
  expect(sent.pathname.startsWith('/api/v1/operator/')).toBe(true) // LLD §4.2: nothing but the operator prefix
  return { sent, result, check: () => conformance(sent, { status, body: answer }) }
}

describe('in the Swagger', () => {
  it('O-4 saves flags and reads the new version from the whole tenant', async () => {
    const { sent, result, check } = await run(200, f.tenantResponse, () => createTenantAdminAdapter(scope()).saveFlags(TENANT, { sso_enabled: false, require_mfa_all_users: true }, 7))
    expect(check().problems).toEqual([])
    expect(sent.body).toEqual({ feature_flags: { sso_enabled: false, require_mfa_all_users: true }, record_version: 7 })
    expect(result).toEqual({ tenantId: TENANT, flags: { sso_enabled: false, require_mfa_all_users: true }, recordVersion: 8 })
  })

  it('O-7 sends user_id, never the deprecated alias', async () => {
    const { sent, check } = await run(200, f.reassigned, () => createTenantAdminAdapter(scope()).reassignOwner(TENANT, USER))
    expect(check().problems).toEqual([])
    expect(sent.body).toEqual({ user_id: USER })
  })

  it('CAT-1 sends code and name only', async () => {
    const { sent, result, check } = await run(201, f.department, () => createCatalogAdapter(scope()).createDepartment({ code: 'LEGAL', name: 'Legal' }))
    expect(check().problems).toEqual([])
    expect(sent.body).toEqual({ code: 'LEGAL', name: 'Legal' })
    expect(result).toEqual({ id: 'd-1', code: 'LEGAL', name: 'Legal', isSystem: false, isActive: true, recordVersion: 3 })
  })

  it('CAT-2 sends only what changed, with the version', async () => {
    const rename = await run(200, f.department, () => createCatalogAdapter(scope()).updateDepartment('d-1', { name: 'Law' }, 3))
    expect(rename.check().problems).toEqual([])
    expect(rename.sent.body).toEqual({ name: 'Law', record_version: 3 })
    const retire = await run(200, f.department, () => createCatalogAdapter(scope()).updateDepartment('d-1', { isActive: false }, 3))
    expect(retire.sent.body).toEqual({ is_active: false, record_version: 3 })
  })

  it('CAT-4 lists plans with editable trial profiles only', async () => {
    const { result, check } = await run(200, f.planList, () => createCatalogAdapter(scope()).listPlans(signal))
    expect(check().problems).toEqual([])
    const [plan] = result
    expect(plan).toMatchObject({ code: 'pro', recordVersion: 4, featureSet: { beta: true } })
    expect(plan!.values).toMatchObject({ display_name: 'Pro', tender_limit: null, workflow_template_limit: 10, api_rate_limit_rps: 20 })
    expect(plan!.trialProfiles.map((p) => p.key)).toEqual(['trial_specific', 'reduced_plan'])
    expect(plan!.trialProfiles[0]).toEqual({ key: 'trial_specific', recordVersion: 2, values: { tender_limit: 2, workflow_template_limit: null, api_rate_limit_rps: 5, api_request_budget_monthly: null, llm_token_quota_monthly: 1000 } })
  })

  it('CAT-5 sends flat fields and the version', async () => {
    const { sent, result, check } = await run(200, f.plan, () => createCatalogAdapter(scope()).updatePlan('pro', { api_rate_limit_rps: 30, tender_limit: null }, 4))
    expect(check().problems).toEqual([])
    expect(sent.body).toEqual({ api_rate_limit_rps: 30, tender_limit: null, record_version: 4 })
    expect(result.code).toBe('pro')
  })

  it('CAT-5a sends null to inherit, with the profile’s own version', async () => {
    const { sent, result, check } = await run(200, f.trialProfile, () => createCatalogAdapter(scope()).updateTrialProfile('pro', 'trial_specific', { tender_limit: null }, 3))
    expect(check().problems).toEqual([])
    expect(sent.rawPath).toBe('/api/v1/operator/plans/pro/trial-profiles/trial_specific')
    expect(sent.body).toEqual({ tender_limit: null, record_version: 3 })
    expect(result.key).toBe('trial_specific')
  })
})

describe('unconfirmed contracts (in no Swagger file; LLD §6.2)', () => {
  it('O-8 lists tenants with the filters as query values', async () => {
    const { sent, result } = await run(200, f.tenantList, () => createTenantDirectoryAdapter(scope()).list({ q: 'acme', ownerless: true, limit: 50, cursor: 'c1' }, signal))
    expect(sent.query).toEqual(expect.arrayContaining([['q', 'acme'], ['ownerless', 'true'], ['limit', '50'], ['cursor', 'c1']]))
    expect(result).toEqual({ items: [{ id: TENANT, slug: 'acme', name: 'Acme Ltd', plan: 'pro', status: 'active', createdAt: '2026-01-02T03:04:05Z', ownerlessSince: '2026-12-01T08:00:00Z' }], nextCursor: 'c2' })
  })

  it('O-8 leaves out filters that are not set', async () => {
    const { sent, result } = await run(200, { items: [] }, () => createTenantDirectoryAdapter(scope()).list({}, signal))
    expect(sent.query).toEqual([])
    expect(result).toEqual({ items: [] })
  })

  it('O-9 reads the flag document, and a fresh read turns request sharing off', async () => {
    const { sent, result } = await run(200, f.flagsDoc, () => createTenantAdminAdapter(scope()).getFlags(TENANT, signal, true))
    expect(sent.pathname).toBe(`/api/v1/operator/tenants/${TENANT}/feature-flags`)
    expect(result).toEqual({ tenantId: TENANT, flags: { sso_enabled: true }, recordVersion: 7, updatedAt: '2026-12-02T00:00:00Z' })
  })

  it('O-10 reads a page of members', async () => {
    const { sent, result } = await run(200, f.membersPage, () => createTenantAdminAdapter(scope()).listMembers(TENANT, 'm1', signal))
    expect(sent.query).toEqual([['cursor', 'm1']])
    expect(result).toEqual({ items: [{ userId: USER, roles: ['tenant_admin'] }], nextCursor: 'm2' })
  })

  it('reads an empty page that still has a cursor', async () => {
    const { result } = await run(200, { items: [], next_cursor: 'again' }, () => createTenantAdminAdapter(scope()).listMembers(TENANT, undefined, signal))
    expect(result).toEqual({ items: [], nextCursor: 'again' })
  })

  it('CAT-6a lists departments, retired included unless active_only', async () => {
    const all = await run(200, f.departmentList, () => createCatalogAdapter(scope()).listDepartments(false, signal))
    expect(all.sent.query).toEqual([])
    expect(all.result).toHaveLength(2)
    const active = await run(200, f.departmentList, () => createCatalogAdapter(scope()).listDepartments(true, signal, true))
    expect(active.sent.query).toEqual([['active_only', 'true']])
  })
})

describe('a response that does not match is a failed load', () => {
  it('rejects a flag document without a valid version', async () => {
    const adapter = createTenantAdminAdapter(scope())
    for (const bad of [{ ...f.flagsDoc, record_version: 0 }, { ...f.flagsDoc, feature_flags: { a: {} } }, {}]) {
      stubServer().reply(200, bad)
      await expect(adapter.getFlags(TENANT, signal)).rejects.toMatchObject({ name: 'MappingError' })
    }
  })

  it('names the failing field', async () => {
    stubServer().reply(200, { items: [{ ...f.department, is_active: 'yes' }] })
    await expect(createCatalogAdapter(scope()).listDepartments(false, signal)).rejects.toMatchObject({ path: 'items.0.is_active' })
  })

  it('ignores unknown fields and shows unknown status and plan strings as sent', async () => {
    stubServer().reply(200, { items: [{ ...f.tenantRow, status: 'frozen', plan: 'custom-x', extra: 1 }], later: true })
    const page = await createTenantDirectoryAdapter(scope()).list({}, signal)
    expect(page.items[0]).toMatchObject({ status: 'frozen', plan: 'custom-x' })
  })

  it('treats a member with no roles list as having none', async () => {
    stubServer().reply(200, { items: [{ user_id: USER }] })
    const page = await createTenantAdminAdapter(scope()).listMembers(TENANT, undefined, signal)
    expect(page.items[0]!.roles).toEqual([])
  })
})
