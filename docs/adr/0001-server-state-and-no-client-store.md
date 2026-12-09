# ADR 0001: Server state with TanStack Query; no client store

- Status: accepted (2026-12-07), from LLD §3
- Context: the console has cursor lists, versioned documents and post-write invalidation. web-shell ADR 0002 keeps server state out of the shell and says domain remotes follow the constitution's TanStack Query rule. There is no client state shared between screens.
- Decision: TanStack Query is bundled in this remote (not shared through Module Federation), with `retry: false` because the SDK `ApiClient` already retries GET, PUT and DELETE. One `QueryClient` per mount, cleared on unmount. No Zustand. Filters live in the URL; dialog state lives in React.
- Consequences: re-reads after a write or a `409` pass `dedupe: false`. `dependency-cruiser` allows TanStack imports only from `src/app` and `src/presentation/features`.
