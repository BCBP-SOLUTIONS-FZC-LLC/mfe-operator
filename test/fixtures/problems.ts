import { createApiClient } from '@bcbp-solutions-fzc-llc/frontend-sdk/http'
import { PlatformProblemTypes } from '@bcbp-solutions-fzc-llc/frontend-sdk/problem'
import { mockProblem } from '@bcbp-solutions-fzc-llc/frontend-sdk/testing'
import { rs } from '@rstest/core'

/** The error the real ApiClient throws for a problem answer (call rs.unstubAllGlobals() afterwards). */
export async function problemError(type: keyof typeof PlatformProblemTypes, extra?: Parameters<typeof mockProblem>[1]): Promise<unknown> {
  rs.stubGlobal('fetch', async () => mockProblem(PlatformProblemTypes[type], extra))
  try {
    await createApiClient({ mfe: 'operator' }).patch('/v1/operator/plans/:code', { params: { code: 'p' }, body: {}, retry: false })
  } catch (e) {
    return e
  }
  throw new Error('expected a failure')
}
