// What every adapter needs: the SDK client. The operator has no tenant scope; the tenant ID in a path is
// the one being administered, passed per call. Every route template starts with /v1/operator/ (LLD §4.2).
import type { ApiClient } from '@bcbp-solutions-fzc-llc/frontend-sdk/http'

export interface ApiScope {
  readonly client: ApiClient
}

/** The request option for an optional abort signal. */
export function withSignal(signal?: AbortSignal): { signal?: AbortSignal } {
  return signal ? { signal } : {}
}

/** Reads: `fresh` turns request sharing off (the re-read after a write or a conflict). */
export function readOptions(signal?: AbortSignal, fresh?: boolean): { signal?: AbortSignal; dedupe?: false } {
  return { ...withSignal(signal), ...(fresh ? { dedupe: false as const } : {}) }
}
