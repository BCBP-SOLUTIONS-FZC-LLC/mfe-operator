import { createTestPlatform } from '@bcbp-solutions-fzc-llc/frontend-sdk/testing'
import { registerMessages } from '../../src/infrastructure/configuration/messages'

/** Permissions of the platform operator, as web-shell's operatorPermissions grants them. */
export const OPERATOR_PERMISSIONS = ['read:platform', 'manage:platform'] as const

type Options = Parameters<typeof createTestPlatform>[0]

/** A fresh SDK runtime as a tenant member (the default): not an operator. */
export function startPlatform(o: Options = {}) {
  const platform = createTestPlatform({ permissions: [], ...o })
  registerMessages()
  return platform
}

/** A fresh SDK runtime in the operator realm. The operator has no session context by design (LLD §16). */
export function startOperatorPlatform(o: Options = {}) {
  const platform = createTestPlatform({
    workspace: { realm: 'bcbp-platform', trial: false, operator: true } as never,
    config: { auth: { operatorRealm: 'bcbp-platform' } } as never,
    permissions: [...OPERATOR_PERMISSIONS],
    ...o,
  })
  registerMessages()
  return platform
}
