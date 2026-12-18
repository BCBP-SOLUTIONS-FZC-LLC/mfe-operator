// The shapes the services answer with, as schemas. Every response is checked against one: a mismatch is a
// failed load, never a half-rendered page. Unknown extra fields are ignored; unknown `status`, `plan` and
// role strings are kept as sent. Zod runs in jitless mode because the CSP forbids `eval` (LLD §6.3).
import { z } from 'zod'

z.config({ jitless: true })

const version = z.number().int().min(1)
const nullableInt = z.number().int().nullable().optional()
const scalar = z.union([z.string(), z.number(), z.boolean()])

// O-8 (contract unconfirmed: in no Swagger file)
export const tenantListDto = z.object({
  items: z.array(
    z.object({
      id: z.string(), slug: z.string(), name: z.string(), plan: z.string(), status: z.string(),
      ownerless_since: z.string().nullable().optional(), created_at: z.string(),
    }),
  ),
  next_cursor: z.string().nullable().optional(),
})

// W-8 (R&G): 202 body
export const rematerialiseDto = z.object({ generation_id: z.string(), artefact_id: z.string(), workflow_id: z.string(), rematerialised_at: z.string() })

// O-9 (contract unconfirmed)
export const flagsDto = z.object({
  tenant_id: z.string(), feature_flags: z.record(z.string(), scalar), record_version: version, updated_at: z.string().optional(),
})

// O-4 answers with the whole tenant (TenantResponse)
export const tenantAfterFlagsDto = z.object({
  id: z.string(), feature_flags: z.record(z.string(), scalar), record_version: version, updated_at: z.string().optional(),
})

// O-10 (contract unconfirmed)
export const membersDto = z.object({
  items: z.array(z.object({ user_id: z.string(), roles: z.array(z.string()).nullable().optional() })),
  next_cursor: z.string().nullable().optional(),
})

// DepartmentResponse; the list envelope (CAT-6a) is unconfirmed
export const departmentDto = z.object({
  id: z.string(), code: z.string(), name: z.string(), is_system: z.boolean(), is_active: z.boolean(), record_version: version,
})
export const departmentListDto = z.object({ items: z.array(departmentDto) })

export const trialProfileDto = z.object({
  record_version: version,
  tender_limit: nullableInt, workflow_template_limit: nullableInt, api_rate_limit_rps: nullableInt,
  api_request_budget_monthly: nullableInt, llm_token_quota_monthly: nullableInt,
})

export const planDto = z.object({
  code: z.string(), record_version: version, display_name: z.string(),
  tender_limit: nullableInt, workflow_template_limit: nullableInt, api_rate_limit_rps: z.number().int(),
  api_request_budget_monthly: nullableInt, llm_token_quota_monthly: nullableInt,
  audit_query_window_days: z.number().int(), trial_duration_days: z.number().int(),
  model_tier: z.string(), custom_branding: z.string(), sso_enabled: z.boolean(),
  feature_set: z.record(z.string(), z.unknown()).nullable().optional(),
  trial_profiles: z.record(z.string(), trialProfileDto).nullable().optional(),
})
export const planListDto = z.object({ items: z.array(planDto) })
