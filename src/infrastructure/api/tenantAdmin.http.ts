import type { TenantAdminPort } from '../../domain/repositories/ports'
import { toFlags, toFlagsFromTenant, toMemberPage } from './mappers'
import { readOptions, withSignal, type ApiScope } from './scope'

/** O-9, O-10 (contract unconfirmed), O-4 and O-7 (in iam-org-membership.yaml). */
export function createTenantAdminAdapter({ client }: ApiScope): TenantAdminPort {
  return {
    async getFlags(tenantId, signal, fresh) {
      const res = await client.get('/v1/operator/tenants/:id/feature-flags', { params: { id: tenantId }, ...readOptions(signal, fresh) })
      return toFlags(res.data)
    },
    async saveFlags(tenantId, flags, version) {
      const res = await client.patch('/v1/operator/tenants/:id/feature-flags', { params: { id: tenantId }, body: { feature_flags: flags, record_version: version } })
      return toFlagsFromTenant(res.data)
    },
    async listMembers(tenantId, cursor, signal) {
      const res = await client.get('/v1/operator/tenants/:id/members', { params: { id: tenantId }, query: { cursor }, ...withSignal(signal) })
      return toMemberPage(res.data)
    },
    async reassignOwner(tenantId, userId) {
      // Idempotent (LLD §8.4 step 6). `new_owner_user_id` is a deprecated alias: never sent.
      await client.post('/v1/operator/tenants/:id/reassign-owner', { params: { id: tenantId }, body: { user_id: userId } })
    },
  }
}
