import type { GenerationsPort } from '../../domain/repositories/ports'
import { rematerialiseDto } from './dto'
import { read } from './mappers'
import type { ApiScope } from './scope'

/**
 * W-8 (R&G). The tenant whose run is restarted goes in the body: an operator's token carries no tenant, and
 * the SDK and the gateway drop `x-tenant-id`. Never pass it as a header.
 */
export function createGenerationsAdapter({ client }: ApiScope): GenerationsPort {
  return {
    async rematerialise(tenantId, generationId, ticketRef, reason) {
      const res = await client.post('/v1/operator/generations/:id/rematerialise', {
        params: { id: generationId },
        body: { tenant_id: tenantId, ticket_ref: ticketRef.trim(), ...(reason ? { reason } : {}) },
      })
      const d = read(rematerialiseDto, res.data)
      return { generationId: d.generation_id, artefactId: d.artefact_id, workflowId: d.workflow_id, rematerialisedAt: d.rematerialised_at }
    },
  }
}
