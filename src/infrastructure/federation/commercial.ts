// The one move out of this remote: from a tenant's page to the same tenant's Commercial pages, a different remote
// (`billing-operator`, mounted by the shell at /operator/billing/*; Commercial spec §4.3, §5.10). The shell's router
// does the move through the SDK's navigate() (LLD §4.2 rule 3 still holds inside the console, where the remote's own
// router moves). The link shows only when the environment says that remote is served: runtime flag
// `commercial.operator`, off by default, because the remote is not deployed yet and a link to nothing is worse than none.
import { getFlag } from '@bcbp-solutions-fzc-llc/frontend-sdk/flags'
import { navigate } from '@bcbp-solutions-fzc-llc/frontend-sdk/nav'
import type { CommercialPort } from '../../domain/repositories/ports'

export const COMMERCIAL_REMOTE = 'billing-operator'
export const COMMERCIAL_FLAG = 'commercial.operator'

export const commercialLink: CommercialPort = {
  available: () => getFlag<boolean>(COMMERCIAL_FLAG, false) === true,
  open: (path) => navigate(COMMERCIAL_REMOTE, path),
}
