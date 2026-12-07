import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { Plan, PlanValue, TrialProfile } from '../../domain/entities/plan'
import { measureLoad } from './measure'
import { useServices } from './services'

/** CAT-4. Shared by the plan filter and the plans screens (`staleTime` 60 s, LLD §10). */
export function usePlans() {
  const { catalog, telemetry } = useServices()
  return useQuery({
    queryKey: ['plans'],
    staleTime: 60_000,
    queryFn: ({ signal }) => measureLoad(telemetry, 'plans', () => catalog.listPlans(signal)),
  })
}

/** What an editor card needs about one document: its values and the version to send back. */
export interface Applied {
  readonly values: Readonly<Record<string, PlanValue | null>>
  readonly recordVersion: number
}

/** Keeps the cached plan list in step with a write, and re-reads it without request sharing. */
export function usePlanCache() {
  const { catalog, telemetry } = useServices()
  const queryClient = useQueryClient()
  const key = ['plans'] as const
  return {
    /** A plan as CAT-5 returned it. Profiles the answer does not carry stay as cached (a plan write does not touch them). */
    applyPlan(plan: Plan) {
      queryClient.setQueryData<readonly Plan[]>(key, (plans) =>
        plans?.map((p) => (p.code === plan.code ? { ...plan, trialProfiles: [...plan.trialProfiles, ...p.trialProfiles.filter((old) => !plan.trialProfiles.some((n) => n.key === old.key))] } : p)),
      )
    },
    /** A profile as CAT-5a returned it. The plan's own version is unchanged by it. */
    applyProfile(code: string, profile: TrialProfile) {
      queryClient.setQueryData<readonly Plan[]>(key, (plans) =>
        plans?.map((p) => (p.code === code ? { ...p, trialProfiles: p.trialProfiles.map((t) => (t.key === profile.key ? profile : t)) } : p)),
      )
    },
    /** The newest plans (after a lost race or an unknown result); throws if they cannot be read. */
    async reread(): Promise<readonly Plan[]> {
      const plans = await measureLoad(telemetry, 'plans', () => catalog.listPlans(new AbortController().signal, true))
      queryClient.setQueryData(key, plans)
      return plans
    },
  }
}
