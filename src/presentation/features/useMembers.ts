import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import { listMembersPage } from '../../application/queries/listMembers'
import { measureLoad } from './measure'
import { useServices } from './services'

export const membersKey = (tenantId: string) => ['tenant', tenantId, 'members'] as const

/** O-10: a tenant's active members, a page at a time (`staleTime: 0`, LLD §10). */
export function useMembers(tenantId: string) {
  const { admin, telemetry } = useServices()
  return useInfiniteQuery({
    queryKey: membersKey(tenantId),
    staleTime: 0,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => measureLoad(telemetry, 'members', () => listMembersPage(admin, tenantId, pageParam, signal)),
    getNextPageParam: (last) => last.nextCursor,
  })
}

/** After O-7: this tenant's members and every tenant list are stale (LLD §10). */
export function useInvalidateAfterReassign(tenantId: string): () => void {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({ queryKey: membersKey(tenantId) })
    void queryClient.invalidateQueries({ queryKey: ['tenants'] })
  }
}
