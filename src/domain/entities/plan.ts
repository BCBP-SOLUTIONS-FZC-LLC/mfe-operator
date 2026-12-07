import type { RecordVersion } from './common'

export type PlanValue = string | number | boolean
export type TrialProfileKey = 'trial_specific' | 'reduced_plan'
/** Profiles that exist but are not edited here (LLD §8.6 step 4). */
export const READ_ONLY_PROFILES = ['full_plan', 'custom'] as const

export interface FieldDescriptor {
  readonly key: string
  readonly labelKey: string
  readonly type: 'int' | 'bool' | 'enum' | 'text'
  readonly min?: number
  readonly options?: readonly string[]
  /** null means "unlimited" on a plan, "inherit the plan" in a trial profile. */
  readonly nullable: boolean
}

/** From IAM `PlanPatchRequest` (iam-catalog-admin.yaml). `feature_set` is an open object, shown read-only. */
export const PLAN_FIELDS: readonly FieldDescriptor[] = [
  { key: 'display_name', labelKey: 'plans.field.display_name', type: 'text', nullable: false },
  { key: 'tender_limit', labelKey: 'plans.field.tender_limit', type: 'int', min: 0, nullable: true },
  { key: 'workflow_template_limit', labelKey: 'plans.field.workflow_template_limit', type: 'int', min: 0, nullable: true },
  { key: 'api_rate_limit_rps', labelKey: 'plans.field.api_rate_limit_rps', type: 'int', min: 1, nullable: false },
  { key: 'api_request_budget_monthly', labelKey: 'plans.field.api_request_budget_monthly', type: 'int', min: 0, nullable: true },
  { key: 'llm_token_quota_monthly', labelKey: 'plans.field.llm_token_quota_monthly', type: 'int', min: 0, nullable: true },
  { key: 'audit_query_window_days', labelKey: 'plans.field.audit_query_window_days', type: 'int', min: 1, nullable: false },
  { key: 'trial_duration_days', labelKey: 'plans.field.trial_duration_days', type: 'int', min: 0, nullable: false },
  { key: 'model_tier', labelKey: 'plans.field.model_tier', type: 'enum', options: ['basic', 'standard', 'premium'], nullable: false },
  { key: 'custom_branding', labelKey: 'plans.field.custom_branding', type: 'enum', options: ['none', 'logo'], nullable: false },
  { key: 'sso_enabled', labelKey: 'plans.field.sso_enabled', type: 'bool', nullable: false },
]

/** From IAM `TrialProfilePatchRequest`: every field nullable (null = inherit the plan). */
export const TRIAL_PROFILE_FIELDS: readonly FieldDescriptor[] = PLAN_FIELDS.filter((f) =>
  ['tender_limit', 'workflow_template_limit', 'api_rate_limit_rps', 'api_request_budget_monthly', 'llm_token_quota_monthly'].includes(f.key),
).map((f) => ({ ...f, nullable: true }))

export interface TrialProfile {
  readonly key: TrialProfileKey
  readonly values: Readonly<Record<string, PlanValue | null>>
  readonly recordVersion: RecordVersion
}

export interface Plan {
  readonly code: string
  readonly values: Readonly<Record<string, PlanValue | null>>
  readonly featureSet: Readonly<Record<string, unknown>>
  readonly trialProfiles: readonly TrialProfile[]
  readonly recordVersion: RecordVersion
}
