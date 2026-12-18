/** Metric label values (LLD §13). Never tenant IDs, user IDs or slugs. */
export const ACTIONS = ['save_flags', 'reassign_owner', 'create_department', 'rename_department', 'retire_department', 'restore_department', 'update_plan', 'update_trial_profile', 'rematerialise_generation'] as const
export type OperatorAction = (typeof ACTIONS)[number]
export const RESOURCES = ['tenants', 'flags', 'members', 'departments', 'plans'] as const
export type OperatorResource = (typeof RESOURCES)[number]

/**
 * The SDK registry's `outcome` vocabulary: success; failure (rejected for a reason: a rule, a 4xx, a lost
 * race); error (a fault: 5xx, network, timeout, an unknown result). The LLD's `conflict` and `unknown`
 * would be dropped by the SDK, so they fold into failure and error.
 */
export const OUTCOMES = ['success', 'failure', 'error'] as const
export type Outcome = (typeof OUTCOMES)[number]
export const LOAD_OUTCOMES = ['success', 'error'] as const
export type LoadOutcome = (typeof LOAD_OUTCOMES)[number]

/** A measurement that finishes once: a second `finish` is ignored. */
export interface Measurement<O extends string> {
  /** `error` is what failed, for the log only (never a label); it is ignored on success. */
  finish(outcome: O, error?: unknown): void
}

export interface OperatorTelemetry {
  loadStarted(resource: OperatorResource): Measurement<LoadOutcome>
  actionStarted(action: OperatorAction): Measurement<Outcome>
}
