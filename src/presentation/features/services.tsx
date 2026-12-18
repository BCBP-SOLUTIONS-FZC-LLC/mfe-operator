// What the screens call: the four ports, the telemetry port and the problem reader. The composition
// root (app/providers) supplies the HTTP adapters; a test supplies its own.
import { createContext, useContext } from 'react'
import type { ProblemReader } from '../../application/ports/problems'
import type { OperatorTelemetry } from '../../domain/events/operator-events'
import type { CatalogPort, GenerationsPort, TenantAdminPort, TenantDirectoryPort } from '../../domain/repositories/ports'

export interface OperatorServices {
  readonly directory: TenantDirectoryPort
  readonly admin: TenantAdminPort
  readonly catalog: CatalogPort
  readonly generations: GenerationsPort
  readonly telemetry: OperatorTelemetry
  readonly problems: ProblemReader
}

const ServicesContext = createContext<OperatorServices | undefined>(undefined)

export const OperatorServicesProvider = ServicesContext.Provider

/** Services supplied by an outer provider (a test), or undefined. */
export const useProvidedServices = (): OperatorServices | undefined => useContext(ServicesContext)

export function useServices(): OperatorServices {
  const services = useContext(ServicesContext)
  if (!services) throw new Error('OperatorServicesProvider is missing')
  return services
}
