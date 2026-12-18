# Architecture

`mfe-operator` is the platform-operator console: a Module Federation remote (`operator`, global `window.__platform_mfe_operator`, owner domain `iam`) that web-shell's **operator deployment** mounts at `/operator/*`. The design is [docs/lld/mfe-operator-lld.md](docs/lld/mfe-operator-lld.md); §19 there records where the build differs from it.

## Runtime

```
operator deployment (web-shell, realm bcbp-platform)
  └─ loads remoteEntry.js (integrity-checked) ─ shares React, the OTel API and the platform SDK
       └─ ./App  = OperatorProviders → OperatorGate → router → OperatorLayout → page
```

- **No props, no tenant.** Operator, permissions, sign-out and step-up come from the SDK. An operator has no session context, so no tenant-only hook or route is used; a test forbids them, `/v1/me`, `/v1/public` and `/v1/tenants`, raw storage, console output, `dangerouslySetInnerHTML`, tokens and identity headers.
- **The gate.** `OperatorGate` mounts routes only when `useIsOperator()` and `read:platform` hold. Otherwise it shows a notice and nothing is requested (the standalone page at `/` is always in this state). It is a hint; the gateway authorises every request.
- **API.** Every call goes through the SDK client to `/v1/operator/…` (the page sees `/api/v1/operator/…`). A test requires every template to start with `/v1/operator/` and forbids `delete` (departments are retired, never deleted). IAM's routes name the tenant in the path; R&G's only operator route (W-8, restart a generation run) names it in the **body**, because an operator token has no tenant and `x-tenant-id` is dropped by the SDK and stripped by the gateway.

## Layers

`presentation → application → domain`; `infrastructure` implements domain ports; `app` is the only composition root (`app/providers/composition.ts`). `.dependency-cruiser.cjs` enforces it (`npm run arch-lint`).

| Layer | Holds |
|---|---|
| `domain` | Entities, ports (`TenantDirectoryPort`, `TenantAdminPort`, `CatalogPort`, `GenerationsPort`), pure `plan*` rules that turn a form into a request or a refusal, telemetry names |
| `application` | The `ProblemReader` port and `listMembersPage` (follows empty pages that carry a cursor) |
| `infrastructure` | HTTP adapters, Zod DTOs (jitless: the CSP forbids `eval`), mappers, `problemReader`, metrics, i18n catalogue |
| `presentation` | Pages, components, and `features/` hooks (TanStack Query, `useGuardedMutation`) |
| `app` | Providers, layouts, routes, the two entries |

## Writes: `useGuardedMutation`

Every write goes through it, and nothing else may send one.

1. If `useStepUp().needed`, save the draft, `reauthenticate()`, and stop. After the redirect the draft is restored and **the operator presses Save again**; it never submits by itself.
2. Send. A `403 DENY_MFA_STALE` takes the same path as step 1.
3. Classify the result: success; **conflict** (409, reads `record_version`); **outcome unknown** (timeout, network, 5xx: say so, re-read, never re-send on its own); failure (shown as a problem, never the server's text); offline.
4. A lost race re-reads with `fresh` and offers "Reload and keep my choices", which keeps only the fields the operator changed, or "Discard mine".

## Screens

The directory and ownerless lists, a tenant page with tabs **Feature flags** (O3), **Owner** (O4) and **AI generation** (O16), then Departments (O1) and Plans (O2). O16 (`GenerationTab`, `generations.http.ts`) restarts a lost generation run through R&G's W-8. It has the same write path as the others (`useGuardedMutation`, draft restored after a step-up, a confirm dialog naming the tenant) and keeps a 5xx's own message even though the guard calls it an unknown result. It is checked against R&G's pinned Swagger and usable only when the platform realm is live and the operator edge routes `/api/v1/operator/generations` to R&G (LLD §18 #16, §19.4).

## Look

Styling comes from web-shell's master CSS, which owns the Aura tokens, base and components. This remote's `src/app/styles/index.css` is only Tailwind's entry, `tailwind.config.js` is a copy of web-shell's (keep them identical), and the shared class strings (card, table, fields, buttons, filter button) live in `presentation/theme/styles.ts`. daisyUI stays for dialogs, alerts and tabs. Pages follow `html[data-theme]`; the shell keeps the theme.

## Dependencies

The three platform packages (`frontend-sdk`, `webpack-preset`, `eslint-plugin`) are pinned to one exact version, never newer than web-shell's, and upgraded by hand; everything else is kept at the latest by Dependabot and manual sweeps. `test/unit/dependencies.test.ts` enforces the policy, and [.claude/operations.md](.claude/operations.md) is the runbook (including the Node 26 image check). `npm run typecheck` runs TypeScript 7 (`tsc`); `tsc6` is the TypeScript 6 API that typescript-eslint needs.

## State

TanStack Query, one client per mount, cleared on unmount, `retry: false`; no client store ([ADR 0001](docs/adr/0001-server-state-and-no-client-store.md)). Query keys and `staleTime` follow LLD §10 (flags 0, directory 30 s, catalogues 60 s). The only persisted state is the step-up draft.

## Contract and tests

- `scripts/contracts.mjs` pins the IAM Swagger files and R&G's; adapters are tested against them. Routes in no file (O-4, O-8, O-9, O-10, CAT-6a) are tested against the LLD §6.2 shapes and named "unconfirmed". W-8 belongs to R&G: its whole Swagger (OpenAPI 3.1) is pinned beside the IAM files with the R&G commit, and `generations.contract.test.ts` checks the route, request, reader and declared statuses; the adapter is also tested for the absence of identity headers.
- `test/unit`, `test/contract`, `test/e2e` (mock API over HTTP), `test/integration` (built remote through a share scope), `test/browser` (three engines, CSP, Trusted Types, axe; no identity, so it cannot reach a tenant tab, and the O16 axe check runs in `test/unit`), `test/smoke` (nginx image). The runner is rstest; `test/unit/dependencies.test.ts` checks the dependency policy. LLD §19.2 lists them.
- `npm run mock-api` serves the development mock (port 5019); with web-shell: `DEV_OPERATOR=1 DEV_API_URL=http://localhost:5019 npm run dev`.

## Build and release

Rsbuild builds two environments into `dist/`: `remote` (the container, SDK external) and `standalone` (the page at `/`, SDK bundled). `npm run build` also writes `remote-manifest-entry.json` with the integrity of `remoteEntry.js`. The image is built on Node 26 and served by nginx-unprivileged with the production CSP (both base images pinned by digest); each deployment mounts its own `/config/runtime.json`. Budgets: `npm run budget`. Hand-off drafts for web-shell and the platform: [docs/handoff/](docs/handoff/README.md).
