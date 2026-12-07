import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { Department } from '../../domain/entities/department'
import { measureLoad } from './measure'
import { useServices } from './services'

const key = (activeOnly: boolean) => ['departments', activeOnly] as const

/** CAT-6a: the catalogue with retired departments included, or active ones only (`staleTime` 60 s, LLD §10). */
export function useDepartments(activeOnly: boolean) {
  const { catalog, telemetry } = useServices()
  return useQuery({
    queryKey: key(activeOnly),
    staleTime: 60_000,
    queryFn: ({ signal }) => measureLoad(telemetry, 'departments', () => catalog.listDepartments(activeOnly, signal)),
  })
}

/** Keeps both cached lists in step with a write, and re-reads the catalogue without request sharing. */
export function useDepartmentCache() {
  const { catalog, telemetry } = useServices()
  const queryClient = useQueryClient()
  const replaceAll = (all: readonly Department[]) => {
    queryClient.setQueryData(key(false), all)
    queryClient.setQueryData(key(true), all.filter((d) => d.isActive))
  }
  return {
    /** A department as a write returned it: replaces its row, or adds a new one. */
    apply(dept: Department) {
      const merge = (rows: readonly Department[] | undefined) => {
        if (!rows) return rows
        return rows.some((d) => d.id === dept.id) ? rows.map((d) => (d.id === dept.id ? dept : d)) : [...rows, dept]
      }
      queryClient.setQueryData<readonly Department[]>(key(false), merge)
      queryClient.setQueryData<readonly Department[]>(key(true), (rows) => {
        const next = merge(rows)
        return next?.filter((d) => d.isActive)
      })
    },
    /** The newest list (after a lost race, a refused write or an unknown result); throws if it cannot be read. */
    async reread(): Promise<readonly Department[]> {
      const all = await measureLoad(telemetry, 'departments', () => catalog.listDepartments(false, new AbortController().signal, true))
      replaceAll(all)
      return all
    },
  }
}
