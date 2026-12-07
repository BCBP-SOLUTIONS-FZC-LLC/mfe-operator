import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { FlagOverrides } from '../../domain/entities/tenant'
import { measureLoad } from './measure'
import { useServices } from './services'

export const flagsKey = (tenantId: string) => ['tenant', tenantId, 'flags'] as const

/** O-9. `staleTime: 0`: an open page always shows the newest version it has seen (LLD §10). */
export function useTenantFlags(tenantId: string) {
  const { admin, telemetry } = useServices()
  return useQuery({
    queryKey: flagsKey(tenantId),
    staleTime: 0,
    queryFn: ({ signal }) => measureLoad(telemetry, 'flags', () => admin.getFlags(tenantId, signal)),
  })
}

/** Replaces the cached document (with an O-4 answer or a fresh re-read) so every reader sees it. */
export function useRememberFlags(tenantId: string): (doc: FlagOverrides) => void {
  const queryClient = useQueryClient()
  return (doc) => void queryClient.setQueryData(flagsKey(tenantId), doc)
}
