// The only wiring point: SDK client → HTTP adapters → services (LLD §3).
import { createApiClient, type ApiClient } from '@bcbp-solutions-fzc-llc/frontend-sdk/http'
import type { OperatorServices } from '../../presentation/features/services'
import { createCatalogAdapter } from '../../infrastructure/api/catalog.http'
import { createGenerationsAdapter } from '../../infrastructure/api/generations.http'
import { problemReader } from '../../infrastructure/api/problem'
import { createTenantAdminAdapter } from '../../infrastructure/api/tenantAdmin.http'
import { createTenantDirectoryAdapter } from '../../infrastructure/api/tenantDirectory.http'
import { metricsTelemetry } from '../../infrastructure/telemetry/metrics'
import { APP_ID } from '../../shared/constants/app'

export function createOperatorServices(client: ApiClient = createApiClient({ mfe: APP_ID })): OperatorServices {
  const scope = { client }
  return {
    directory: createTenantDirectoryAdapter(scope),
    admin: createTenantAdminAdapter(scope),
    catalog: createCatalogAdapter(scope),
    generations: createGenerationsAdapter(scope),
    telemetry: metricsTelemetry,
    problems: problemReader,
  }
}
