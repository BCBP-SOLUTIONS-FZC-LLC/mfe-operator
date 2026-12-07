# Implementation Prompt: mfe-operator (platform operator console)

Paste the prompt below into a fresh Claude Code session started in the `mfe-operator` checkout, with the sibling repos (`web-shell`, `mfe-admin`, `mfe-dashboard`, `platform-reactcommon` if present) and the shared `docs/` folder beside it (`/Users/balaji/BCBP/xpertpms/docs`). It was written against [mfe-operator-lld.md](mfe-operator-lld.md) v0.1 (7 Dec 2026) and the IAM Swagger files in `docs/IAM_swagger/`. If either changes, update this prompt with it.

Notes:
- The repo contains only `README.md` and `docs/`. This is a **greenfield scaffold**, so the prompt starts at step 0 (scaffold) and uses `mfe-admin` as the model for tooling and conventions.
- It builds the LLD's screens in the LLD's order (§17): frame and gate, tenant directory and O3, O1, O4, O2. It stops at known blockers and asks instead of inventing.
- The LLD lives at `docs/mfe-operator-lld.md` (not `docs/lld/`). Move it to `docs/lld/` first if you want the layout used by the other remotes; the prompt reads it from wherever it is.
- `/Users/balaji/Downloads/swagger 3.yaml` was offered as the operator Swagger. It is the **Signup BFF API** (`signup.bcbpsolutions.com`: `/{signup_id}/slug`, `/{signup_id}/status`, `/paid`, `/session`, `/trial`). It has no operator routes, so the prompt does **not** use it. Send the real operator OpenAPI if one exists (the IAM files below cover O-4, O-7 and CAT-1 to CAT-5a only).
- It ends by waiting for a go-ahead. Delete the last sentence to let the session start straight away.

---

````text
You are building `mfe-operator`, the platform-operator console of the Tender Management SaaS platform: a Module Federation remote (container `operator`, global `window.__platform_mfe_operator`, ownerDomain `iam`) that `web-shell`'s operator deployment mounts at `/operator/*`. The repo is empty apart from README.md. Build it exactly as the LLD describes, from the documents, not from memory.

## Source of truth (read first, in this order)
1. docs/mfe-operator-lld.md v0.1 (the LLD). Read all of it. §1.2 defines the marks Stated / Assumed / Proposed; §6 (backend contract) and §18 (open items) decide what you may build now. Once code exists, the code wins: when you diverge, update the LLD and its revision history in the same change.
2. The IAM OpenAPI files in /Users/balaji/BCBP/xpertpms/docs/IAM_swagger/ (Swagger 2.0, `basePath: /api/v1`). The operator routes are in:
   - iam-catalog-admin.yaml: `/operator/departments` (CAT-1), `/operator/departments/{id}` (CAT-2 PATCH, CAT-3 DELETE → 405), `/operator/plans` (CAT-4 list), `/operator/plans/{code}` (CAT-4 single read, CAT-5 PATCH), `/operator/plans/{code}/trial-profiles/{profile}` (CAT-5a). Schemas `http.DepartmentCreateRequest`, `DepartmentPatchRequest`, `DepartmentResponse`, `PlansListResponse`, `PlanResponse`, `PlanPatchRequest`, `TrialProfilePatchRequest`.
   - iam-org-membership.yaml: `PATCH /operator/tenants/{id}/feature-flags` (O-4) and `POST /operator/tenants/{id}/reassign-owner` (O-7). Schemas `http.OperatorFeatureFlagsRequest`, `TenantResponse`, `OperatorReassignOwnerRequest`, `OperatorReassignOwnerResponse`, `ProblemResponse`.
   Do NOT use `/Users/balaji/Downloads/swagger 3.yaml`: it is the Signup BFF, not an operator API.
3. The shell and SDK, read-only: ../web-shell/docs/operator-deployment.md, src/app/bootstrap/operator.tsx, src/app/routes/OperatorApp.tsx, src/domain/rules/operatorPermissions.ts, docs/lld/web-shell-lld.md and ADR 0002; the SDK sources for `/http`, `/problem`, `/react`, `/authz`, `/testing` (find them in node_modules of a sibling, or in ../platform-reactcommon). The LLD §1.3 lists the same documents; if a path moved, find it and say so.
4. ../mfe-admin: the model for repo layout, `.dependency-cruiser.cjs`, `rsbuild.config.ts` with `pluginPlatform`, adapters on the SDK `ApiClient` with route templates, the reader/mapper split with `MappingError`, the problem reader, contract tests with pinned Swagger copies (`test/contract`, `PIN.json`, `contracts:check`), Dockerfile and nginx, CI, ADRs, CHANGELOG, VERSIONING and observability docs. Copy its approach; do not invent a new one.
5. ../mfe-dashboard/docs/lld/implementation-prompt.md only as a style reference for how work is staged.
6. The Workflow spec (/Users/balaji/BCBP/xpertpms/docs/workflow-product-screen-spec.md) only for its O5 note: global modules and starters are **not** in this console (LLD §2.2). Build nothing for them.

Where the LLD, the Swagger, the shell and the SDK disagree, say so and ask; do not silently pick one.

## What the Swagger already settles (LLD "Assumed" items you may now treat as Stated, after you re-check each against the YAML)
| LLD item | Swagger says |
|---|---|
| CAT-1 `POST /v1/operator/departments` | Body `{code, name}` required (`is_system` exists in the schema; never send it). `201` DepartmentResponse; `409 duplicate_code`; `400`, `403` |
| CAT-2 `PATCH /v1/operator/departments/:id` | Body `{name?, is_active?, record_version}`. `200`; `404`; `409 optimistic_lock_conflict`; `422 field_immutable \| system_name_immutable \| system_department_cannot_be_retired` |
| CAT-3 `DELETE` | Always `405`. No delete control |
| CAT-4 plans | **Under the operator prefix**: `GET /v1/operator/plans` → `{items: PlanResponse[]}` and `GET /v1/operator/plans/:code` (`code` ∈ starter, pro, enterprise). This closes LLD §18 #3 |
| CAT-5 `PATCH /v1/operator/plans/:code` | Body is **flat fields**, not a generic map: `display_name`, `tender_limit`, `workflow_template_limit`, `api_rate_limit_rps` (min 1), `api_request_budget_monthly`, `llm_token_quota_monthly`, `audit_query_window_days` (min 1), `trial_duration_days`, `model_tier` (basic, standard, premium; null rejected), `custom_branding` (none, logo), `sso_enabled`, `feature_set` (object), plus `record_version`. Nullable ones (`x-nullable`) mean "unlimited" when null. Errors: `400 no_mutable_field \| invalid_feature_value \| validation_error`, `404`, `409 optimistic_lock_conflict`. This is the field list LLD §8.6 step 7 and §18 #4 were waiting for |
| CAT-5a `PATCH …/trial-profiles/:profile` | `profile` ∈ trial_specific, reduced_plan. Body: `tender_limit`, `workflow_template_limit`, `api_rate_limit_rps`, `api_request_budget_monthly`, `llm_token_quota_monthly` (all nullable = inherit the plan) plus its own `record_version` |
| O-4 `PATCH /v1/operator/tenants/:id/feature-flags` | Path confirmed. Body `{feature_flags: {…scalars}, record_version}`. **Response is a full `TenantResponse`** (id, slug, name, plan, status, `feature_flags`, `record_version`, `ownerless_since`, …), not the `{tenant_id, feature_flags, record_version, updated_at}` shape in LLD §6.2. Errors: `400 unknown_feature_flag \| invalid_feature_value`, `403`, `404`. The YAML lists no `409`; the LLD and IAM's reply say `409 optimistic_lock_conflict`, so keep the handler and report the gap |
| O-7 | `POST /v1/operator/tenants/:id/reassign-owner`, body `{user_id}` (`new_owner_user_id` is a deprecated alias: never send it). `200` → `{tenant_id, user_id, roles, ownerless_since}`. `422 invalid_owner_candidate` (not an active member), `409 tenant_offboarded`, `400`, `403`. This closes LLD §18 #2 |

## Still NOT in any Swagger you were given (keep Assumed, build on mocks, list as blockers)
- O-8 `GET /v1/operator/tenants` (list, `ownerless=true`, `q`, cursor), O-9 `GET …/tenants/:id/feature-flags`, O-10 `GET …/tenants/:id/members`, CAT-6a `GET /v1/operator/departments`. The LLD says these are built but not merged. Write the adapters against the LLD shapes, behind schemas in `dto.ts`, and mark each in code and in the report as "contract unconfirmed".
- O-4's `record_version` description says it comes from `GET /api/v1/tenants/:id`, a route an operator cannot call. LLD §6.2 says O-9 returns it. Confirm they are the same tenant version before relying on it.
- The status and plan enum values for the directory filters (LLD §8.2), and whether O-4 omits keys to mean "no override" (LLD §18 #5). Do not guess; keep the LLD's stated default and flag it.

## Blockers to check before writing feature code (stop and report if unmet)
1. Platform packages (LLD header, §15.1): `@bcbp-solutions-fzc-llc/frontend-sdk`, `webpack-preset` and `eslint-plugin` at **1.0.0-alpha.11**, the first version with operator support, never newer than web-shell's. Check what web-shell and the registry actually have, and that `useIsOperator`, `useStepUp`, `useBeforeAuthRedirect`, `useHasPermission('read'|'manage','platform')`, `createApiClient({ mfe: 'operator' })` and `createTestPlatform` exist as the LLD §5 says. If alpha.11 is unavailable, stop and ask.
2. `.npmrc` / `NODE_AUTH_TOKEN` (`read:packages`) for the private registry. Do not commit a token.
3. The shell's stand-in operator remote (LLD §17 step 1): find it in web-shell and report how it is wired, so this remote replaces it without breaking the shell's browser tests.
4. Dev server port 5009, strict, CORS open (LLD §4). Check it does not clash with another remote's port in the sibling repos.
5. The test-harness gap (LLD §16): `createTestPlatform` always supplies a session context. Confirm how to build a `PlatformProvider` with no `context`, as the LLD describes, before writing component tests.
6. Local Keycloak (LLD §15.3, §18 #10): no `bcbp-platform` realm was found. Do not try to create one; run against the mock API only.

## Architecture rules (enforce with tooling, not review)
- Layers per LLD §3: `presentation → application → domain`; `infrastructure` implements domain ports; `app` is the only composition root (`app/providers/composition.ts`). `presentation/` never imports `infrastructure/`. `.dependency-cruiser.cjs` in "allowed" mode, plus a layers test as in mfe-admin.
- Runtime contract (LLD §4) is the SemVer surface: remote name `operator`, `./App` default export, no props, mount `/operator/*`. Shared modules: React, React DOM, `@opentelemetry/api` and every SDK subpath (`import: false`); `react-router-dom` and TanStack Query are bundled.
- Forbidden, enforced by ESLint `no-restricted-imports` and tests: `useSessionContext`, `useReadOnly`, tenant `useFeatureFlag`, `useRefreshSessionContext`, `useSwitchWorkspace`; any API template not starting with `/v1/operator/` (one test over all adapters); `/me/*`, `/public/*`, `/tenants/*`; SDK `/nav` `navigate()`; identity headers (`x-user-id`, `x-tenant-id`, `x-tenant-roles`); raw storage, console, tokens, `dangerouslySetInnerHTML`, inline script, runtime CSS-in-JS.
- Server state: TanStack Query in the remote, `retry: false` (the SDK `ApiClient` already retries GET, PUT and DELETE; POST and PATCH are never silently resent). The re-read after a write or a `409` passes `dedupe: false`. One `QueryClient` per mount, cleared on unmount. No Zustand. Write `docs/adr/0001` recording both choices. Query keys and `staleTime` per LLD §10.
- Every response is validated against a schema in `dto.ts` (Proposed: Zod in jitless mode because the CSP forbids `eval`). A mismatch is a failed load, logged once, never half-rendered. Ignore unknown extra fields; show unknown `status`, `plan` and role strings as sent.
- Domain rules (LLD §7.3) are pure `plan*` functions returning `{ ok: true, request } | { ok: false, failure }`, tested on both paths. Never put `code` or `is_system` in an update body.
- Every write goes through `useGuardedMutation` (LLD §9.2): check step-up → save the draft to session storage → `reauthenticate()` → restore the draft → **the operator presses Save again**; never auto-submit. Handle `403 DENY_MFA_STALE` the same way. Step-up is a convenience, never described as enforcement.
- Outcome-unknown handling (LLD §11): a write that ends in `TimeoutError`, `NetworkError` (not offline) or `5xx` other than a gateway deny shows "We couldn't confirm the change", re-reads, then allows another try. O-7 is idempotent and may simply be retried.
- Compare error codes case-insensitively (`optimistic_lock_conflict` vs `OPTIMISTIC_LOCK_CONFLICT`). A catalogue `409` carries the current `record_version` in `error.extensions.record_version`.
- Confirm dialogs name the tenant (name and slug). Owner reassignment needs the slug typed. Tenant and department names are rendered escaped.
- i18n: namespace `operator`, English only, every string in `src/infrastructure/configuration/locales/en.json`, no hard-coded words (syntax-tree test), no unused keys. Dates via `formatDate` with the UTC value as a tooltip. Codes (`sso_enabled`, `trial_specific`, role names) are translated for display and sent unchanged.
- Accessibility WCAG 2.1 AA: captioned tables, labelled filters, focus trapped in dialogs and returned to the trigger, `role="status"` messages, no state by colour alone, usable at 320 px.
- Metrics (LLD §13): `iam_operator_actions_total{action,outcome}`, `iam_operator_loads_total{resource,outcome}`, `iam_operator_load_duration_seconds{resource}`. Write `docs/observability/metrics.md` first, then the code, and a `metrics-check` script. Never use tenant IDs, user IDs or slugs as labels. One `warn` log per failed load or write, with route template, `error_code` and request ID; no member lists, flag values or names.

## Build order (one small, reviewable change each, with tests)
0. Scaffold from mfe-admin's tooling: package.json (three platform packages pinned exactly to alpha.11), rsbuild with `pluginPlatform({ role: 'remote', name: 'operator', exposes: { './App': './src/App.tsx' } })`, tsconfig, eslint, dependency-cruiser, vitest, Playwright, Dockerfile (nginx-unprivileged on 8080, `remoteEntry.js` `no-cache`, hashed assets immutable), CI, `docs/adr/0001`, CHANGELOG, VERSIONING, README update. Dev server on port 5009. Scripts per LLD §15.1.
1. Federation expose, `OperatorGate`, `OperatorLayout` (header, environment badge, operator name, Sign out, navigation), route table with `useRouteTemplate` per page, per-page `MFEErrorBoundary`, `NotFoundPage`. The gate renders its notice and mounts **no page** when `useIsOperator()` is false or `read:platform` is denied, so nothing is requested.
2. Mock API (`scripts/mock-operator-api.mjs`, LLD §15.3): gincommon-shaped problems, stale-version case, empty-page-with-cursor case. Shared components: DataTable, ConfirmDialog, ConflictDialog, ProblemPanel, TenantHeader, ShortId, TriStateToggle, EnvironmentBadge.
3. Domain entities, rules and ports (LLD §7), with both-path tests. Then `dto.ts`, mappers, problem reader and the three HTTP adapters, with contract tests against vendored, SHA-256-pinned copies of `iam-catalog-admin.yaml` and `iam-org-membership.yaml` (PIN.json and `contracts:check`, as mfe-admin). Routes absent from those files are tested against the LLD shapes and labelled unconfirmed.
4. Tenant directory and O3 feature flags (LLD §8.2, §8.3): URL-held filters, `useInfiniteQuery`, deep-link tenant identification (`TenantHeader` from router state, else O-8 with `q=<slug>`, match on `id`, writes disabled if unidentified), tri-state flags, confirm dialog with before/after, `409` ConflictDialog.
5. O1 Departments (LLD §8.5): list with retired included and "Active only", create, rename, retire, restore (restore is Assumed), system protections, the "within 10 minutes" toast. No delete control.
6. O4 Reassign owner (LLD §8.4): ownerless list, owner tab, `listMembers` follows `next_cursor` through empty pages up to 20 requests, pasted-ID filter over loaded members, typed-slug confirmation, `422 invalid_owner_candidate` and `409 tenant_offboarded` messages, action disabled for a tenant that is not ownerless (LLD §18 #7 default).
7. O2 Plans (LLD §8.6), now unblocked by the Swagger: a field-descriptor table in `domain/` built from the `PlanPatchRequest` and `TrialProfilePatchRequest` fields above (`{ key, labelKey, type, min?, max?, options?, nullable }`), cards for the plan and each of `trial_specific` and `reduced_plan` with their own version, dirty state and Save, "Inherit from plan" sending `null`, null on a plan field shown as "Unlimited", `full_plan` and `custom` not editable, `409` scoped to its card. `feature_set` is an open object: show it read-only unless the LLD or IAM says how to edit it, and report it.
8. Hardening: the shell contract spec (new `web-shell/test/browser` spec for a real build, `OPERATOR_DIST`, as `ME_DIST`: `useIsOperator` true, `manage:platform` true, no context, no `/me` or `/public` calls). Draft it and hand it back; do not change web-shell yourself. Then e2e on `mockApi` (not-operator makes no request; search and paging; flag save; flag `409`; department system protections; catalogue `409` reading `record_version`; owner reassignment with typed slug; unknown outcome after timeout; step-up with draft restore and no auto-submit; deep link without router state), Playwright under CSP and Trusted Types in three engines, axe, integration test of the built `remoteEntry.js` through a shell share scope, bundle budget (entry 230 KB, total 270 KB gzip, re-measure), image smoke test, docs (LLD revision row, ARCHITECTURE.md, CHANGELOG [Unreleased], README).

## Working rules
- After each step run `npm run lint`, `npm run arch-lint`, `npm run typecheck` (or `tsc`), `npm run test:ci` (95% gate on statements, branches, functions, lines), and the browser suite when UI changed.
- Do not invent routes or fields. If something is neither in the LLD nor in the IAM Swagger, stop and list it under LLD §18 numbers.
- Do not resolve the LLD's open items yourself (§18: #1 to #10, including the step-up window, member names, O-7 for non-ownerless tenants and the audit privacy note). Record the dependency, build behind the stated default, and carry on.
- Work in this repo only. Treat web-shell, mfe-admin and every other sibling as read-only; draft any shell change (manifest entry, `operatorMfaFreshnessSeconds`, browser spec) as a file under `docs/handoff/` for me to raise.
- Never commit secrets or tokens. Do not commit, push or open PRs unless I ask. Do not run against a real IdP or production API.
- Keep the LLD accurate: when something is built, replace its Proposed/Assumed marks with the as-built text and add a revision-history row.

## Definition of done for this milestone
- `npm run dev` on 5009 plus the mock API, mounted in web-shell with `DEV_OPERATOR=1 DEV_API_URL=<mock>`: the gate, frame, tenant directory, O3, O1, O4 and O2 work end to end on mocks, including the `409` dialogs, the step-up draft restore and the unknown-outcome path.
- Standalone (`/` on the remote) shows the gate notice and makes no request.
- Lint, arch-lint, types, the 95% coverage gate, contract tests, metrics check, browser and axe suites, bundle budget and the image smoke test are green.
- A short report lists what remains blocked: the unconfirmed O-8, O-9, O-10 and CAT-6a contracts, O-4's missing `409` in the Swagger and the source of its `record_version`, the status and plan enums, flag-omission semantics, the web-shell handoff files, OP-G2 and the Keycloak realm, and the LLD §18 items.

Start by reading the documents, then reply with:
1. which of blockers 1–6 you confirmed, could not confirm, or found resolved;
2. every place the LLD disagrees with the IAM Swagger (start with the O-4 response shape, the CAT-5 flat fields against the LLD's generic `values` map, and the `Plan` type in LLD §7.1) and your proposed fix to the LLD;
3. a step-0 and step-1 plan listing the exact files you will create;
4. anything else that contradicts across the LLD, the Swagger, the shell and the sibling repos.

Wait for my go-ahead before writing code.
````
