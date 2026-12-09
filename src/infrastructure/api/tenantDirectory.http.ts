import type { TenantDirectoryPort } from '../../domain/repositories/ports'
import { toTenantPage } from './mappers'
import { withSignal, type ApiScope } from './scope'

/** O-8 `GET /v1/operator/tenants` (contract unconfirmed: in no Swagger file). */
export function createTenantDirectoryAdapter({ client }: ApiScope): TenantDirectoryPort {
  return {
    async list(q, signal) {
      const res = await client.get('/v1/operator/tenants', {
        query: { status: q.status, plan: q.plan, ownerless: q.ownerless ? true : undefined, q: q.q, cursor: q.cursor, limit: q.limit },
        ...withSignal(signal),
      })
      return toTenantPage(res.data)
    },
  }
}
