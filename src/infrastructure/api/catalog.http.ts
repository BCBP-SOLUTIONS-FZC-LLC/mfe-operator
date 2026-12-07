import type { CatalogPort } from '../../domain/repositories/ports'
import { toDepartment, toDepartments, toPlan, toPlans, toTrialProfile } from './mappers'
import { readOptions, type ApiScope } from './scope'

/** CAT-1, CAT-2, CAT-4, CAT-5, CAT-5a (iam-catalog-admin.yaml); the department list (CAT-6a) is unconfirmed. */
export function createCatalogAdapter({ client }: ApiScope): CatalogPort {
  return {
    async listDepartments(activeOnly, signal, fresh) {
      const res = await client.get('/v1/operator/departments', { query: { active_only: activeOnly ? true : undefined }, ...readOptions(signal, fresh) })
      return toDepartments(res.data)
    },
    async createDepartment({ code, name }) {
      // `is_system` exists in the schema; never sent.
      const res = await client.post('/v1/operator/departments', { body: { code, name } })
      return toDepartment(res.data)
    },
    async updateDepartment(id, patch, version) {
      const body = { ...(patch.name !== undefined ? { name: patch.name } : {}), ...(patch.isActive !== undefined ? { is_active: patch.isActive } : {}), record_version: version }
      const res = await client.patch('/v1/operator/departments/:id', { params: { id }, body })
      return toDepartment(res.data)
    },
    async listPlans(signal, fresh) {
      const res = await client.get('/v1/operator/plans', readOptions(signal, fresh))
      return toPlans(res.data)
    },
    async updatePlan(code, patch, version) {
      const res = await client.patch('/v1/operator/plans/:code', { params: { code }, body: { ...patch, record_version: version } })
      return toPlan(res.data)
    },
    async updateTrialProfile(code, profile, patch, version) {
      const res = await client.patch('/v1/operator/plans/:code/trial-profiles/:profile', { params: { code, profile }, body: { ...patch, record_version: version } })
      return toTrialProfile(profile, res.data)
    },
  }
}
