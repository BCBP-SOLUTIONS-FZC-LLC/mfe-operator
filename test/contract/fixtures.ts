// Answers as the services send them. Routes in the pinned Swagger are validated against it by the
// harness; the four routes in no Swagger file (O-8, O-9, O-10, the department list) follow LLD §6.2.
import { TENANT, USER } from './harness'

export const tenantRow = { id: TENANT, slug: 'acme', name: 'Acme Ltd', plan: 'pro', status: 'active', ownerless_since: '2026-12-01T08:00:00Z', created_at: '2026-01-02T03:04:05Z' }
export const tenantList = { items: [tenantRow], next_cursor: 'c2' }
export const flagsDoc = { tenant_id: TENANT, feature_flags: { sso_enabled: true }, record_version: 7, updated_at: '2026-12-02T00:00:00Z' }
export const tenantResponse = { id: TENANT, slug: 'acme', name: 'Acme Ltd', plan: 'pro', status: 'active', feature_flags: { sso_enabled: false, require_mfa_all_users: true }, record_version: 8, ownerless_since: '2026-12-01T08:00:00Z' }
export const membersPage = { items: [{ user_id: USER, roles: ['tenant_admin'] }], next_cursor: 'm2' }
export const reassigned = { tenant_id: TENANT, user_id: USER, roles: ['tenant_owner'], ownerless_since: '' }

export const department = { id: 'd-1', code: 'LEGAL', name: 'Legal', is_system: false, is_active: true, record_version: 3 }
export const departmentList = { items: [department, { ...department, id: 'd-2', code: 'HR', name: 'People', is_system: true }] }

const profile = (v: number) => ({ record_version: v, tender_limit: 2, workflow_template_limit: null, api_rate_limit_rps: 5, api_request_budget_monthly: null, llm_token_quota_monthly: 1000 })
export const plan = {
  code: 'pro', record_version: 4, display_name: 'Pro', tender_limit: null, workflow_template_limit: 10, api_rate_limit_rps: 20,
  api_request_budget_monthly: 100000, llm_token_quota_monthly: null, audit_query_window_days: 365, trial_duration_days: 14,
  model_tier: 'standard', custom_branding: 'logo', sso_enabled: true, feature_set: { beta: true },
  trial_profiles: { trial_specific: profile(2), reduced_plan: profile(5), full_plan: profile(1) },
}
export const planList = { items: [plan] }
export const trialProfile = profile(3)
