import type { Cursor, Page, RecordVersion } from '../entities/common'
import type { Department } from '../entities/department'
import type { FlagOverrides, Member, Tenant } from '../entities/tenant'
import type { Plan, PlanValue, TrialProfile, TrialProfileKey } from '../entities/plan'

export interface TenantQuery {
  status?: string
  plan?: string
  ownerless?: boolean
  q?: string
  cursor?: Cursor
  limit?: number
}

export interface TenantDirectoryPort {
  list(query: TenantQuery, signal: AbortSignal): Promise<Page<Tenant>>
}

export interface TenantAdminPort {
  /** `fresh` skips request sharing: the re-read after a write or a 409 must not join an earlier GET. */
  getFlags(tenantId: string, signal: AbortSignal, fresh?: boolean): Promise<FlagOverrides>
  /** O-4 answers with the whole tenant; the result carries its flags and new version. */
  saveFlags(tenantId: string, flags: FlagOverrides['flags'], version: RecordVersion): Promise<FlagOverrides>
  listMembers(tenantId: string, cursor: Cursor | undefined, signal: AbortSignal): Promise<Page<Member>>
  reassignOwner(tenantId: string, userId: string): Promise<void>
}

/** The result of W-8: the restarted run's workflow. */
export interface Rematerialised {
  readonly generationId: string
  readonly artefactId: string
  readonly workflowId: string
  readonly rematerialisedAt: string
}

/** R&G's only operator route (W-8). The target tenant travels in the body, never as a header. */
export interface GenerationsPort {
  rematerialise(tenantId: string, generationId: string, ticketRef: string, reason?: string): Promise<Rematerialised>
}

export interface CatalogPort {
  listDepartments(activeOnly: boolean, signal: AbortSignal, fresh?: boolean): Promise<readonly Department[]>
  createDepartment(input: { code: string; name: string }): Promise<Department>
  updateDepartment(id: string, patch: { name?: string; isActive?: boolean }, version: RecordVersion): Promise<Department>
  listPlans(signal: AbortSignal, fresh?: boolean): Promise<readonly Plan[]>
  updatePlan(code: string, patch: Readonly<Record<string, PlanValue | null>>, version: RecordVersion): Promise<Plan>
  updateTrialProfile(code: string, profile: TrialProfileKey, patch: Readonly<Record<string, PlanValue | null>>, version: RecordVersion): Promise<TrialProfile>
}
