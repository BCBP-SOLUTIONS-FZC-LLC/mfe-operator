import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import type { Tenant } from '../../domain/entities/tenant'
import { planTenantQuery } from '../../domain/rules/operator-rules'
import { measureLoad } from './measure'
import { useServices } from './services'

export interface TenantFilters {
  q?: string
  status?: string
  plan?: string
  ownerless?: boolean
}

/** The tenant directory: cursor paging, `limit` a page (default 50), held by the URL's filters and page size (LLD §8.2, §10). */
export function useTenants(filters: TenantFilters, limit = 50) {
  const { directory, telemetry } = useServices()
  return useInfiniteQuery({
    queryKey: ['tenants', filters, limit],
    staleTime: 30_000,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => {
      const plan = planTenantQuery({ ...filters, limit, ...(pageParam ? { cursor: pageParam } : {}) })
      if (!plan.ok) throw new Error(plan.failure)
      return measureLoad(telemetry, 'tenants', () => directory.list(plan.request, signal))
    },
    getNextPageParam: (last) => last.nextCursor,
  })
}

/**
 * No operator route reads one tenant by ID (LLD §8.2, §18 #12). A tenant is identified from router state, else
 * by asking the directory for its slug and matching on `id`; the slug is only a lookup hint. Unidentified means
 * the ID alone is known, and the page disables writes.
 */
export function useTenantIdentity(tenantId: string, slug: string | undefined, fromState: Tenant | undefined) {
  const { directory, telemetry } = useServices()
  const known = fromState?.id === tenantId ? fromState : undefined
  const lookup = useQuery({
    queryKey: ['tenants', { q: slug }, 'identify', tenantId],
    enabled: !known && !!slug,
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      const page = await measureLoad(telemetry, 'tenants', () => directory.list({ q: slug, limit: 50 }, signal))
      return page.items.find((t) => t.id === tenantId)
    },
  })
  return { tenant: known ?? lookup.data, loading: !known && !!slug && lookup.isPending }
}
