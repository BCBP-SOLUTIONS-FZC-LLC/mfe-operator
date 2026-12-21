# mfe-operator — Low-Level Design

## Tender Management SaaS Platform — Platform Operator Console Remote (`operator`)

| | |
|---|---|
| Repository | `xpertpms/mfe-operator` (as built at v0.3: §19; the design text was written before the code and §19 wins where they differ) |
| Status | **Implemented.** O1 to O4 and the directory are built; O16 (restart a generation run) is built and contract-checked against R&G's Swagger; it is usable once the operator edge routes it to R&G (§18 #16, §19.4) |
| Version | `0.4`, 18 December 2026 (design text `0.1`, 7 December 2026) |
| Host | `web-shell` **operator deployment** (`auth.operatorRealm`), mounting this remote at `/operator/*` with `RemoteBoundary remote="operator" module="./App"`, no props |
| Owner domain | `iam` |
| Platform SDK | `@bcbp-solutions-fzc-llc/frontend-sdk`, `webpack-preset`, `eslint-plugin` **`1.0.0-alpha.12`** (alpha.11 was the first with operator support; alpha.12 is what web-shell v0.7.0 pins); never newer than the shell's |
| Runtime | React 19, React Router 7, TanStack Query 5, Tailwind 4 + daisyUI 5 on web-shell's master CSS; Rsbuild 2; nginx on 8080. Tooling: TypeScript 7.1 (`tsc`, with the TypeScript 6 API kept as `tsc6` for tools), rstest, Playwright 1.66; image built on Node 26 (§19.5) |
| Screens | O1 Departments, O2 Plans and trial profiles, O3 Tenant feature-flag overrides, O4 Reassign owner, O16 Restart a generation run |

### Revision history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-07 | First draft, including IAM's reply of 2026-12-04 to OP-FE-Q1 to Q12 |
| 0.2 | 2026-12-07 | As built: the console is implemented (§19 lists where the code differs from this text and why). The design text above is unchanged |
| 0.4 | 2026-12-18 | Dependencies to their latest, the master-CSS look and the Envoy local stack recorded (§12, §15.3, §19.5), dependency policy tests, upgrade runbook (`.claude/operations.md`) |
| 0.3 | 2026-12-18 | O16, restart a lost generation run (R&G W-8): §2, §3, §4.3, §6, §7, §8.7, §9, §14, §16, §19.4. SDK packages to `1.0.0-alpha.12`. R&G's Swagger pinned and W-8 checked against it |

### Contents

1. Document overview
2. Scope and boundaries
3. Architecture and source layout
4. Runtime contract with the shell
5. Platform SDK usage
6. Backend contract
7. Domain model, rules and ports
8. Screens and flows
9. Authorization and step-up
10. State, caching and storage
11. Failure handling
12. UI, accessibility and i18n
13. Observability
14. Security
15. Build, configuration, local development and release
16. Testing
17. Delivery plan
18. Open items, assumptions and risks

---

## 1. Document overview

### 1.1 Purpose

This LLD says how the operator console is built: what it promises its host, which routes it calls, its types and rules, each screen's flow, and how it fails. Once code exists, the code wins.

### 1.2 How to read the confidence marks

| Mark | Meaning |
|---|---|
| **Stated** | Written in a source document or read in shell or SDK code |
| **Assumed** | This draft's inference. Confirm against the service's OpenAPI before coding the adapter |
| **Proposed** | A design decision made here, open to review |

### 1.3 Sources, and what was not read

| Read | Where |
|---|---|
| IAM's reply to the operator handoff (2026-12-04) | `iam-reply-to-frontend-operator-console-handoff.md` |
| Operator deployment | `web-shell/docs/operator-deployment.md`, `src/app/bootstrap/operator.tsx`, `src/app/routes/OperatorApp.tsx`, `src/domain/rules/operatorPermissions.ts` |
| Operator handoffs (2026-11-26) | `web-shell/Claude outputs/{iam,web-shell,reactcommon}-operator-handoff.md` |
| SDK operator handoff (2026-12-04) | `platform-reactcommon/docs/handoff/operator-workspace-handoff.md` |
| Shell and SDK design and code | `web-shell/docs/lld/web-shell-lld.md`, ADR 0002, `platform-reactcommon/docs/{lld,design}`, SDK `/http`, `/problem`, `/react`, `/authz`, `/testing` sources |
| Sibling design | `web-shell/Claude outputs/mfe-admin-lld.md` |

**Not read:** the `mfe-operator` repository, `xpertpms/docs`, the IAM product screen spec (`iam-product-screen-spec.md`, which holds the O1 to O4 wireframes), and the IAM services' LLDs and OpenAPI files. Screen layouts here are therefore proposals, and several paths and field names are **Assumed** (§6, §18).

---

## 2. Scope and boundaries

### 2.1 In scope

| Screen | Purpose | Backend (IAM reply, 2026-12-04) |
|---|---|---|
| Tenant directory | Find a tenant (entry to O3 and O4) | O-8 built, not merged |
| O1 Departments | List, create, rename, retire and restore catalogue departments | CAT-1, CAT-2; CAT-6a built, not merged |
| O2 Plans | List plans; edit a plan and its trial profiles | CAT-4, CAT-5, CAT-5a |
| O3 Feature flags | Read and replace a tenant's flag overrides | O-9 built, not merged; O-4 |
| O4 Reassign owner | List ownerless tenants; promote an active member | O-8 (`ownerless=true`), O-10 built, not merged; O-7 |
| O16 AI generation | Restart a generation run that was lost (a tab on the tenant page) | R&G W-8, in R&G's pinned Swagger (§8.7) |
| Console frame | Header, section navigation, operator name, environment label, sign-out | n/a |

### 2.2 Out of scope

| Concern | Owner or reason |
|---|---|
| Sign-in, MFA, tokens, session, expiry, signed-out screens | SDK `/auth` and web-shell |
| Deciding whether a request is allowed | Gateway (AuthZ Enrichment) and services |
| Operator role map | web-shell `operatorPermissions.ts` |
| Tenant suspension, realm operations, region-portability audit, service-account keys | No operator routes (internal only) |
| `custom` trial profile | Entitlements |
| Deleting a department | Always `405`; retire instead |
| Workflow global modules and starters | Not under `/api/v1/operator/*`, so an operator token cannot reach them |
| Member names in O4 | No operator-scope name read (§18 #6) |
| Operator audit viewer | No operator audit route |
| Any other R&G (LLM) route | W-8 is R&G's only operator route; every other R&G route is tenant-scoped and refuses a platform-realm token (§8.7) |

---

## 3. Architecture and source layout

Layers as in the platform's Frontend Architecture Constitution: `presentation → application → domain`; `infrastructure` implements domain ports; `app` is the composition root.

```
src/
├── App.tsx                      federation expose ./App (default export, no props)
├── app/
│   ├── routes/index.tsx         BrowserRouter basename="/operator", route table
│   ├── providers/               QueryClient, ServicesProvider, composition.ts (only wiring point)
│   ├── layouts/                 OperatorLayout, OperatorGate, per-page error boundary
│   └── bootstrap/               main.tsx (standalone entry)
├── presentation/
│   ├── pages/                   TenantsPage, TenantPage (FlagsTab, OwnerTab, GenerationTab), OwnerlessPage,
│   │                            DepartmentsPage, PlansPage, PlanPage, NotFoundPage
│   ├── components/              DataTable, ConfirmDialog, ConflictDialog, ProblemPanel,
│   │                            TenantHeader, ShortId, TriStateToggle, EnvironmentBadge
│   └── features/                useTenants, useTenantFlags, useMembers, useDepartments, usePlans,
│                                useGuardedMutation (step-up, draft, outcome)
├── application/
│   ├── queries/                 listTenants, getFlags, listMembers, listDepartments, listPlans
│   └── commands/                saveFlags, reassignOwner, createDepartment, updateDepartment,
│                                updatePlan, updateTrialProfile
├── domain/
│   ├── entities/                Tenant, FlagOverrides, Member, Department, Plan, TrialProfile
│   ├── rules/                   operator-rules.ts (pure plan* functions)
│   ├── events/                  action and load names, OperatorTelemetry
│   └── repositories/            TenantDirectoryPort, TenantAdminPort, CatalogPort, GenerationsPort
├── infrastructure/
│   ├── api/                     tenantDirectory.http.ts, tenantAdmin.http.ts, catalog.http.ts,
│   │                            generations.http.ts (W-8),
│   │                            dto.ts, mappers.ts, problem.ts
│   ├── telemetry/               metrics.ts
│   └── configuration/           messages.ts, locales/en.json
└── shared/                      APP_ID = 'operator', formatting helpers, useDraft
```

`.dependency-cruiser.cjs` enforces the layers in "allowed" mode, as web-shell does. `presentation/` never imports `infrastructure/`; from the SDK it uses `/react` hooks and `/i18n` formatting only.

**Server state (Proposed).** TanStack Query, bundled in the remote and not shared. web-shell ADR 0002 keeps it out of the shell but says domain remotes follow the constitution's TanStack Query rule. This console has cursor lists, versioned documents and post-write invalidation. **No Zustand:** there is no client state shared between screens. Record both in `docs/adr/0001`.

---

## 4. Runtime contract with the shell

This is the SemVer surface. A change to any row is MAJOR.

| Item | Value | Mark |
|---|---|---|
| Remote name | `operator` | Stated |
| Container global | `window.__platform_mfe_operator` | Stated |
| Exposed module | `./App`, default export a React component | Stated |
| Props | None | Stated |
| Mount path | `/operator/*` | Stated |
| Manifest entry | `{ entry, version, ownerDomain: "iam", integrity: "sha384-…" }`, in the operator deployment's manifest only | Stated |
| Origin | In the operator deployment's `remotes.allowedOrigins` | Stated |
| Dev server | `http://localhost:5009/remoteEntry.js` | Stated |
| Shared modules | React, React DOM, `@opentelemetry/api`, every SDK subpath (`import: false`). `react-router-dom` and TanStack Query are bundled | Stated / Proposed |

### 4.1 What the shell does and does not provide

| Provided | Not provided |
|---|---|
| Signed-in operator (`useCurrentUser`), operator workspace, locale, sign-out | A session context: `useSessionContext()` is `undefined` **by design** |
| Authorizer and subject `platform_operator` → `read:platform`, `manage:platform` | Any frame: no header, sidebar or banners |
| Telemetry, runtime config, remote loading, error boundary around the remote | Tenant slug, tenant ID, P-35 refresh, workspace switch (`switchWorkspace` rejects) |
| Theme on `html[data-theme]` | A `/t/<slug>/` prefix |

### 4.2 Rules that follow

1. Never call `useSessionContext`, `useReadOnly`, `useFeatureFlag` for tenant flags, `useRefreshSessionContext` or `useSwitchWorkspace`. An ESLint `no-restricted-imports` rule enforces it.
2. Never call `/api/v1/me/*`, `/api/v1/public/*` or `/api/v1/tenants/*`. Every API template starts with `/v1/operator/`; one test asserts this over all adapters.
3. Move inside the console with the remote's own router. The shell's router does not see those moves, and SDK `/nav` `navigate()` would change the URL without moving this remote. The one exception is the tenant page's **Commercial** link, which uses `navigate('billing-operator', '/operator/billing/tenants/:tenantId?slug=…')` to reach the Commercial remote (Commercial spec §4.3); `TenantPage.tsx` alone is exempt from the lint rule. The link shows only when `flags.commercial_link` is `true` in the deployment's `runtime.json` and `billing-operator` is not on the kill switch.
4. Do not initialise the SDK, load `runtime.json` or sign in.

### 4.3 Routes

| Path under `/operator` | Page | Route template | Screen |
|---|---|---|---|
| `/` | redirect to `tenants` | n/a | |
| `tenants` | TenantsPage | `/operator/tenants` | Directory |
| `tenants/:tenantId` | redirect to `…/flags` | n/a | |
| `tenants/:tenantId/flags` | TenantPage, FlagsTab | `/operator/tenants/:tenantId/flags` | O3 |
| `tenants/:tenantId/owner` | TenantPage, OwnerTab | `/operator/tenants/:tenantId/owner` | O4 |
| `tenants/:tenantId/generation` | TenantPage, GenerationTab | `/operator/tenants/:tenantId/generation` | O16 |
| `ownerless` | OwnerlessPage | `/operator/ownerless` | O4 list |
| `departments` | DepartmentsPage | `/operator/departments` | O1 |
| `plans` | PlansPage | `/operator/plans` | O2 |
| `plans/:code` | PlanPage | `/operator/plans/:code` | O2 |
| anything else | NotFoundPage | `/operator/*` | |

Each page calls `useRouteTemplate`. A deep link survives sign-in and reload (the shell's browser tests cover `/operator/tenants`).

---

## 5. Platform SDK usage

| Concern | SDK API |
|---|---|
| Operator mode check (hint) | `useIsOperator` |
| Permissions | `useHasPermission('read','platform')`, `useHasPermission('manage','platform')`, `<Can>` |
| User and sign-out | `useCurrentUser`, `useSignOut` (global by default) |
| Step-up | `useStepUp`, `useBeforeAuthRedirect` |
| API | `createApiClient({ mfe: 'operator' })` in `composition.ts`; route templates such as `/v1/operator/tenants/:id/members` (base `/api`) |
| Errors | `isProblemError`, `ProblemError.errorCode / extensions / traceId / retryAfterSeconds`, `TimeoutError`, `NetworkError`, `gatewayDenyCode`, `problemMessage` |
| Page boundaries | `MFEErrorBoundary mfe="operator"` per page, `resetKeys={[pathname]}` |
| Draft storage | `storage('operator', { area: 'session' })` |
| Text and formats | `registerNamespace('operator', …)`, `useT('operator')`, `formatDate`, `formatNumber` |
| Environment label | `/config` (read only) |
| Logs and metrics | `getLogger({ mfe: 'operator' })`, `getServiceMeter({ mfe: 'operator' })` |
| Tests | `createTestPlatform`, `mockApi`, `mockProblem`, `renderMetricInventory` |

Behaviour of `ApiClient` that the design depends on (read in `http/client.ts`):

| Behaviour | Consequence here |
|---|---|
| GET, PUT and DELETE retry up to 2 times on network error, timeout, `429`, `502`, `503`, `504` | TanStack Query runs with `retry: false`, so retries are not multiplied |
| PATCH and POST are not retried by default | A failed write is reported, never silently resent |
| Identical concurrent GETs share one request | The re-read after a write or a conflict passes `dedupe: false`, so it cannot join a request sent before the write |
| A `401` triggers one token refresh and resend | No `401` handling in the remote |
| Non-standard problem members are in `error.extensions` | Catalog's current version is `error.extensions.record_version` |
| Identity headers are refused | The remote never sends `x-user-id`, `x-tenant-id` or `x-tenant-roles` |

---

## 6. Backend contract

All paths are under `/api`. The gateway accepts the platform realm only on `/api/v1/operator/*`.

### 6.1 Routes

| ID | Method and path | Used by | Path mark | Notes |
|---|---|---|---|---|
| O-8 | `GET /v1/operator/tenants` | Directory, O4 list | Stated | `status`, `plan`, `ownerless=true`, `q` (≤100), `limit` 1–100 (default 50), `cursor` |
| O-9 | `GET /v1/operator/tenants/:id/feature-flags` | O3 | Stated | |
| O-4 | `PATCH /v1/operator/tenants/:id/feature-flags` | O3 | **Assumed** path | Body carries `record_version` |
| O-10 | `GET /v1/operator/tenants/:id/members` | O4 | Stated | |
| O-7 | **Not given** | O4 | **Unknown** | Idempotent, no version |
| CAT-6a | `GET /v1/operator/departments` | O1 | Stated | Includes retired; `?active_only=true` |
| CAT-1 | `POST /v1/operator/departments` | O1 | **Assumed** | No version |
| CAT-2 | `PATCH /v1/operator/departments/:id` | O1 | **Assumed** | `record_version`; retire is `is_active=false` |
| CAT-4 | `GET /v1/operator/plans` | O2 | **Assumed** | Must be under the operator prefix; confirm (§18 #3) |
| CAT-5 | `PATCH /v1/operator/plans/:code` | O2 | **Assumed** | `record_version` |
| CAT-5a | `PATCH /v1/operator/plans/:code/trial-profiles/:profile` | O2 | Stated | Own `record_version`; `null` inherits the plan |
| W-8 | `POST /v1/operator/generations/:id/rematerialise` | O16 | Stated (R&G Swagger, pinned 2026-12-18) | R&G service, not IAM. `tenant_id` in the **body**; `x-tenant-id` is not read. Not merged or deployed yet |

### 6.2 Response shapes

| Route | Shape | Mark |
|---|---|---|
| O-8 | `{ items: [{ id, slug, name, plan, status, ownerless_since, created_at }], next_cursor? }`; offboarded tenants omitted | Stated |
| O-9 | `{ tenant_id, feature_flags, record_version, updated_at }`; `404 tenant_not_found` for unknown or offboarded | Stated |
| O-10 | `{ items: [{ user_id, roles }], next_cursor? }`; suspended skipped; a page may be short or empty and still carry `next_cursor` | Stated |
| CAT-6a | items with `id, code, name, is_system, is_active, record_version` | Field names partly Stated; envelope **Assumed** |
| W-8 | request `{ tenant_id, ticket_ref, reason? }`; `202 { generation_id, artefact_id, workflow_id, rematerialised_at }`; errors `400 VALIDATION_FAILED` (with `validationErrors`), `403 OPERATOR_REQUIRED` (checked before the body), `404 ARTEFACT_NOT_FOUND`, `409 WORKFLOW_STATE_CONFLICT`, `503 WORKFLOW_ENGINE_UNAVAILABLE`; R&G's Swagger says `400 VALIDATION_FAILED` for a sentinel or nil `tenant_id` or a bad ticket; the status for a well-formed tenant that does not exist is not stated, so both `400` and `404` are mapped | Stated |
| CAT-4 | plans with `code`, `record_version`, `trial_profiles` (`trial_specific`, `reduced_plan`); **limit and feature field names unknown** | Partly Stated |

### 6.3 Contract rules

| Rule | Mark |
|---|---|
| `record_version` is an integer ≥ 1 in the body of O-4, CAT-2, CAT-5, CAT-5a and in every response; missing or 0 gives `400` | Stated |
| Stale version: `409 optimistic_lock_conflict` (O-4), `409 OPTIMISTIC_LOCK_CONFLICT` (catalog). Compare error codes without case | Stated |
| Catalog's `409` carries the current `record_version` as a top-level member | Stated |
| A CAT-5a write does not change the plan's version | Stated |
| Catalog changes reach other services after their cache expires, up to 600 s | Stated |
| Operator writes are audited. The tenant Owner sees O-4 and O-7 entries, including the operator's IP and user agent; catalogue writes are not visible to tenants | Stated |

Adapters validate every response against a schema in `dto.ts` (Proposed: Zod, jitless, because the CSP forbids `eval`). A response that does not match is a failed load, logged once, never half-rendered. Unknown extra fields are ignored. Unknown `status`, `plan` or role strings are shown as sent.

---

## 7. Domain model, rules and ports

### 7.1 Entities

```ts
type RecordVersion = number            // integer >= 1
type Cursor = string                   // opaque

interface Tenant {
  id: string; slug: string; name: string
  plan: string; status: string
  ownerlessSince?: string; createdAt: string      // RFC 3339 UTC
}

const FLAG_KEYS = ['sso_enabled', 'custom_branding', 'require_mfa_all_users'] as const
type FlagKey = (typeof FLAG_KEYS)[number]
type FlagChoice = 'inherit' | 'on' | 'off'        // inherit = no override sent

interface FlagOverrides {
  tenantId: string
  flags: Readonly<Record<string, string | number | boolean>>
  recordVersion: RecordVersion
  updatedAt: string
}

interface Member { userId: string; roles: readonly string[] }

interface Department {
  id: string; code: string; name: string
  isSystem: boolean; isActive: boolean
  recordVersion: RecordVersion
}

type TrialProfileKey = 'trial_specific' | 'reduced_plan'
type PlanValue = string | number | boolean
interface TrialProfile {
  key: TrialProfileKey
  values: Readonly<Record<string, PlanValue | null>>   // null = inherit the plan
  recordVersion: RecordVersion
}
interface Plan {
  code: string
  values: Readonly<Record<string, PlanValue>>          // field list pending (§18 #4)
  trialProfiles: readonly TrialProfile[]
  recordVersion: RecordVersion
}
```

### 7.2 Ports

```ts
interface Page<T> { items: readonly T[]; nextCursor?: Cursor }

interface TenantDirectoryPort {
  list(f: { status?: string; plan?: string; ownerless?: boolean; q?: string;
            cursor?: Cursor; limit?: number }, signal: AbortSignal): Promise<Page<Tenant>>
}

interface TenantAdminPort {
  getFlags(tenantId: string, signal: AbortSignal): Promise<FlagOverrides>
  saveFlags(tenantId: string, flags: FlagOverrides['flags'], v: RecordVersion): Promise<FlagOverrides>
  listMembers(tenantId: string, cursor: Cursor | undefined, signal: AbortSignal): Promise<Page<Member>>
  reassignOwner(tenantId: string, userId: string): Promise<void>
}

interface GenerationsPort {
  rematerialise(tenantId: string, generationId: string, ticketRef: string, reason?: string): Promise<Rematerialised>
}

interface CatalogPort {
  listDepartments(activeOnly: boolean, signal: AbortSignal): Promise<readonly Department[]>
  createDepartment(input: { code: string; name: string }): Promise<Department>
  updateDepartment(id: string, patch: { name?: string; isActive?: boolean }, v: RecordVersion): Promise<Department>
  listPlans(signal: AbortSignal): Promise<readonly Plan[]>
  updatePlan(code: string, patch: Plan['values'], v: RecordVersion): Promise<Plan>
  updateTrialProfile(code: string, profile: TrialProfileKey,
                     patch: TrialProfile['values'], v: RecordVersion): Promise<TrialProfile>
}
```

### 7.3 Rules (`domain/rules/operator-rules.ts`)

Pure functions returning `{ ok: true, request }` or `{ ok: false, failure }`. The services re-check everything.

| Rule | Refuses | Produces |
|---|---|---|
| `planTenantQuery` | `q-too-long` (>100) | O-8 query, `limit` clamped to 1–100 |
| `planFlagSave(current, choices)` | `no-change`, `unknown-flag`, `version-missing` | Every allow-listed key that is not `inherit`, plus `record_version` |
| `planDepartmentCreate` | `code-required`, `name-required` | CAT-1 body |
| `planDepartmentRename` | `system-name-immutable`, `name-required`, `no-change` | CAT-2 body `{ name }` |
| `planDepartmentRetire` / `Restore` | `system-cannot-be-retired`, `no-change` | CAT-2 body `{ is_active }` |
| `planPlanPatch` | `no-change`, `version-missing` | Changed fields only |
| `planTrialProfilePatch` | `profile-not-editable` (`full_plan`, `custom`), `no-change` | Changed fields; `null` for inherit |
| `planOwnerReassign` | `tenant-unidentified`, `tenant-not-ownerless` (§8.4), `member-required`, `already-owner` | O-7 call |
| `planRematerialise` / `rematerialiseFailures` | `no-tenant`, `bad-id` (not a UUID), `bad-ticket` (blank or over 128 after trimming), `bad-reason` (over 512); the second function returns every failure so the form marks all fields | W-8 request, every field trimmed, an empty reason left out |

`code` and `is_system` are never put in an update body (the service answers `422 FIELD_IMMUTABLE`).

---

## 8. Screens and flows

### 8.1 Console frame

- Header: console name, **environment badge** from runtime config (production visually distinct), operator name (fallback: short `sub`), Sign out.
- Navigation: Tenants, Ownerless, Departments, Plans. A side rail on wide screens, a menu button on narrow ones.
- `OperatorGate` wraps the routes: if `useIsOperator()` is false or `read:platform` is denied, it renders "This console is available only in the operator deployment" and **mounts no page, so nothing is requested**.

### 8.2 Tenant directory

| Element | Detail |
|---|---|
| Filters | Search (`q`, debounced 300 ms), status, plan, "Ownerless only". Held in the URL query string |
| Plan options | From CAT-4; if that fails, a free-text field |
| Status options | `trial`, `active`, `past_due`, `cancelled`, `suspended` (**Assumed**; confirm the enum) |
| Columns | Name, slug, plan, status, ownerless since, created |
| Paging | Cursor, "Load more" (`useInfiniteQuery`), 50 per page |
| Row action | Open tenant. The row is passed in router state |
| Empty | "No tenants match." Note that offboarded tenants are never listed |

**Identifying a tenant on a deep link (Proposed).** No operator route reads one tenant by ID. `TenantHeader` takes name, slug, plan and status from router state (kept across reload). Links carry `?slug=`; on a cold open the header calls O-8 with `q=<slug>` and matches on `id`. The `slug` is only a lookup hint: the ID match decides. If the tenant cannot be identified, the page shows the ID, stays readable, and **disables writes**.

### 8.3 O3 — Feature-flag overrides

1. Load O-9. Show last-updated time and a row per allow-listed flag with three choices: **Plan default**, **On**, **Off**.
2. Keys returned by O-9 that are not allow-listed are listed read-only and not sent (confirm the server keeps them, §18 #5).
3. Save is enabled when `planFlagSave` succeeds and `manage:platform` is granted.
4. Step-up if needed (§9.2), then a confirm dialog: tenant name and slug, a before/after table, and "This change is recorded, and the tenant Owner can see it in their audit log."
5. Send O-4 with the whole allow-listed set and `record_version`.
6. On success, replace the cached document with the response and show a confirmation.
7. On `409`, re-read O-9 (`dedupe: false`) and open `ConflictDialog`: their values, your values, current values. "Reload and keep my choices" or "Discard mine". Never resend automatically.

> O-4 is a full replacement. Treating an omitted key as "no override" is **Assumed**; confirm before release (§18 #5).

```mermaid
sequenceDiagram
  participant U as Operator
  participant P as FlagsTab
  participant G as Gateway
  participant S as Org and Membership
  P->>G: GET /v1/operator/tenants/:id/feature-flags
  G->>S: with injected identity
  S-->>P: flags, record_version=7
  U->>P: change a flag, Save, Confirm
  P->>G: PATCH flags, record_version=7
  alt version current
    S-->>P: 200 record_version=8
  else changed meanwhile
    S-->>P: 409 optimistic_lock_conflict
    P->>G: GET flags (dedupe off)
    P->>U: ConflictDialog
  end
```

### 8.4 O4 — Reassign owner

1. `ownerless` page: O-8 with `ownerless=true`; columns name, slug, plan, status, ownerless since (oldest first within loaded pages, and the page says so).
2. Owner tab: load O-10. Show **user ID** (short form with copy) and roles. No names exist.
3. **Paging rule:** `listMembers` keeps following `next_cursor` while a page is empty, up to 20 requests; then it shows "Load more". "No active members" appears only when there is no cursor left.
4. A filter box matches the pasted user ID over loaded members, and says it searches loaded members only.
5. Choose a member → step-up if needed → confirm dialog showing the **full** user ID, tenant name and slug, and the audit note. The operator types the tenant slug to enable the button (Proposed).
6. Call O-7. It is idempotent, so "Try again" after a timeout is safe.
7. On success, invalidate this tenant's members and the tenant lists. The ownerless flag may take a moment to clear; do not claim it has until a read shows it.
8. A tenant that is not ownerless can still be opened here. The tab warns "This workspace already has an owner" and keeps the action available only if Product confirms O-7 is meant for that case (§18 #7); default **disabled**.

### 8.5 O1 — Departments

| Action | Flow |
|---|---|
| List | CAT-6a with retired included. Columns: name, code, system, state. Toggle "Active only" |
| Create | Dialog: code, name. CAT-1. Server validation errors shown on the field (`toFieldErrorMap`) |
| Rename | Not offered for system departments. CAT-2 `{ name, record_version }` |
| Retire | Not offered for system departments. Confirm text: "New activations and mappings will be blocked. Workspaces that already use this department keep it." CAT-2 `{ is_active: false }` |
| Restore | CAT-2 `{ is_active: true }` (**Assumed** to be allowed) |
| After any write | Update the row from the response; toast "Other services see this change within 10 minutes" |

There is no delete control.

### 8.6 O2 — Plans and trial profiles

1. List (CAT-4): plan code and its trial profiles.
2. Plan page: one card for the plan and one each for `trial_specific` and `reduced_plan`. Each card has its own version, dirty state and Save.
3. In a trial profile, every field has "Inherit from plan" (sends `null`) or an explicit value; the inherited value is shown beside it.
4. `full_plan` and `custom` are not editable here.
5. Confirm dialog before saving: "This affects every workspace on this plan or profile." with a before/after table.
6. A `409` affects only its card.
7. **Field descriptors.** The editor is driven by a table `{ key, labelKey, type: 'int' | 'bool' | 'enum' | 'text', min?, max?, options? }` in `domain/`. Filling it needs Catalog's OpenAPI (§18 #4). **O2 is not built until then**; no field names are guessed.

---

### 8.7 O16 — Restart a generation run

A tab on the tenant page ("AI generation", beside Flags and Owner); no sidebar link. Origin: LLM screen spec O16, question LLM-FE-Q4.

1. The tenant is the page's (name and slug shown), never typed. Fields: generation id (required UUID, trimmed), ticket reference (1 to 128 characters after trimming), reason (optional, at most 512).
2. **Restart generation** validates, then opens a confirm dialog: "Restart generation {id} for {tenant name}? This is recorded as cross-tenant access with ticket {ticket}." Step-up first if needed; a draft survives the redirect, the form returns filled and the dialog reopens, and nothing is sent until the operator confirms again.
3. W-8 carries `tenant_id` in the body. An operator's platform-realm token has no tenant, the SDK drops identity headers and the gateway strips them, so `x-tenant-id` is never set (the `no-identity-headers` lint rule flags it).
4. `202`: "Restarted at {time} (workflow {id})" with Copy, and the form is cleared so a second press cannot resend. `Idempotency-Key` is sent by default and ignored by R&G; a repeat while the workflow is live is a `409`.
5. Errors: `400` lists the rejected fields by name (never the server's text), `403` "Operator access required", `404` "No generation with that id in this tenant", `409` "This run can't be restarted…", `503` "The generation engine is unreachable — try again". A `503` is an unknown result to `useGuardedMutation`, but the screen keeps the error and shows its message; the dialog stays open and the same request can be repeated.
6. Permission `manage:platform` (a hint; R&G checks the operator role). Metric action `rematerialise_generation`.

## 9. Authorization and step-up

### 9.1 UI hints

| UI | Needs |
|---|---|
| Any page | `useIsOperator()` and `read:platform` |
| Any write control | `manage:platform` |

Both are hints. The realm is the operator signal; there is no role claim and no operator session context. The gateway authorises every request. All operators are equal today; finer operator roles would be a new permission set in web-shell.

### 9.2 Step-up

| Fact | Source |
|---|---|
| The platform realm requires OTP at every login; access tokens last 5 minutes; a session lasts at most 8 hours | IAM reply Q6 |
| The gateway does **not** refuse a stale `auth_time` on operator writes; no window is decided | IAM reply Q6 |
| `useStepUp` uses `auth.operatorMfaFreshnessSeconds`; unset means never needed | SDK |

Design:

1. Every write goes through `useGuardedMutation`: check `needed` → save draft → `reauthenticate()` → return to the same page → restore the draft → **the operator presses Save again** (never auto-submitted).
2. Handle `403 DENY_MFA_STALE` the same way, so a later server rule needs no change.
3. **Recommended:** set `operatorMfaFreshnessSeconds: 900` in the operator `runtime.json`, as IAM's reply suggests keeping an interim value. web-shell's operator deployment doc says it sets none; align the two (§18 #8).
4. This is a convenience control only. It must not be described as enforcement.

---

## 10. State, caching and storage

| Query key | `staleTime` | Invalidated by |
|---|---|---|
| `['tenants', filters]` | 30 s | O-7 |
| `['tenant', id, 'flags']` | 0 | O-4 (replaced with the response) |
| `['tenant', id, 'members']` | 0 | O-7 |
| `['departments', activeOnly]` | 60 s | CAT-1, CAT-2 |
| `['plans']` | 60 s | CAT-5, CAT-5a |

- One `QueryClient` per mount, cleared on unmount, so a signed-out operator's data does not outlive the app.
- A background refetch never overwrites an open edit. The form keeps `baseVersion`; if the fetched version differs, a banner says "Changed since you opened it" with Reload.
- Filters live in the URL. Dialog and selection state live in React.
- Session storage holds only a draft written just before a step-up redirect: `draft:<screen>:<id>` → `{ values, baseVersion }`. Removed once restored. The SDK namespaces it by realm and clears it on sign-out or user change.
- Nothing in local storage. No tokens, member lists or permissions stored.

---

## 11. Failure handling

Show `problemMessage` or a catalogue message chosen by `errorCode` (case-insensitive), with "Copy details" (`traceId`, else `requestId`). Never show server `detail` as the main text.

| Failure | Behaviour |
|---|---|
| Rule refuses | Inline message; nothing sent |
| `400` (including a missing version) | Field errors if present, else "The request was rejected"; log as a client defect |
| `403 DENY_ROLE_INSUFFICIENT`, `DENY_UNRESOLVABLE_SUBJECT` | "Your account isn't allowed to do this." No P-35 refresh exists |
| `403 DENY_MFA_STALE` | Step-up flow (§9.2) |
| `503 DENY_SERVICE_UNAVAILABLE` | "We couldn't check your access, so nothing was done" |
| `404 tenant_not_found` | "This workspace doesn't exist or has been offboarded"; link to the directory |
| `409 optimistic_lock_conflict` / `OPTIMISTIC_LOCK_CONFLICT` | `ConflictDialog` |
| `422 SYSTEM_DEPARTMENT_CANNOT_BE_RETIRED`, `SYSTEM_NAME_IMMUTABLE`, `FIELD_IMMUTABLE` | Specific message and reload the row |
| `404` on a trial profile | "This profile can't be edited here" |
| `429` | "Too many requests"; honour `retryAfterSeconds` |
| Write ends in `TimeoutError`, `NetworkError` (not offline) or `5xx` other than a gateway deny | **Outcome unknown.** "We couldn't confirm the change." Re-read, show the current state, then allow another try. O-7 may simply be retried |
| Offline | "You are offline"; write buttons disabled |
| Load fails | `ProblemPanel` with Retry; keep already loaded pages |
| A page throws | Its `MFEErrorBoundary`; the frame keeps working |
| Remote cannot load, or SDK or React out of range | The shell's `RemoteBoundary` shows its error |
| Session expires | The shell's "Session ended" screen; the remote does nothing |

O-7's own error codes are not documented (§18 #2); until they are, unknown codes use the generic message.

---

## 12. UI, accessibility and i18n

- Look: web-shell's master CSS (`src/shared/ui/index.css`) owns the Aura tokens, base and components; this remote's `src/app/styles/index.css` is only Tailwind's entry and `tailwind.config.js` is a copy of web-shell's (§19.5). Pages follow `html[data-theme]`; the shell keeps the theme and the remote does not store one. The shared classes (card, table, fields, buttons, `btnFilter`) are in `presentation/theme/styles.ts`.
- Fixed elements need no shell offsets: the operator deployment has no frame.
- CSP: no inline script, no runtime CSS-in-JS, no third-party origin, self-hosted assets imported from `src/`, no `dangerouslySetInnerHTML`.
- Accessibility target WCAG 2.1 AA: real tables with captions, labelled filters, focus trapped in dialogs and returned to the trigger, status messages in `role="status"`, state never shown by colour alone, usable at 320 px.
- Namespace `operator`; English only at first (`supportedLocales: ["en"]`). Layout uses logical properties so right-to-left works later. No hard-coded words (syntax-tree test).
- Dates are shown in the browser's time zone with the UTC value as a tooltip (Proposed: operators have no profile time zone).
- Codes (`sso_enabled`, `trial_specific`, role names) are translated for display and sent unchanged.

---

## 13. Observability

Tier 3 metrics with prefix `iam_operator_` (domain `iam`, service `operator`).

| Metric | Type | Labels |
|---|---|---|
| `iam_operator_actions_total` | counter | `action`, `outcome` (`success`, `failure`, `conflict`, `unknown`) |
| `iam_operator_loads_total` | counter | `resource`, `outcome` |
| `iam_operator_load_duration_seconds` | histogram | `resource` |

`action`: `save_flags`, `reassign_owner`, `create_department`, `rename_department`, `retire_department`, `restore_department`, `update_plan`, `update_trial_profile`, `rematerialise_generation`. `resource`: `tenants`, `flags`, `members`, `departments`, `plans`. Tenant IDs, user IDs and slugs are **never** labels.

Logs: one `warn` per failed load or write, with route template, `error_code` and request ID. No member lists, flag values or names. HTTP spans and client metrics come from the SDK. The server-side audit log is the record of who did what; browser telemetry is not.

---

## 14. Security

| Topic | Handling |
|---|---|
| Separation | Own origin, own realm and client; the tenant manifest never lists `operator`; the SDK refuses a tenant workspace here |
| Authorization | Server-side only; UI checks are hints |
| Tokens and identity headers | Never read or set; `no-identity-headers` lint |
| Wrong-tenant writes | Writes need a resolved tenant name; confirm dialogs show it; owner reassignment needs the slug typed |
| Cross-tenant calls to R&G | W-8 names the tenant in the body, never as a header; the operator role is checked before the body; the ticket reference is recorded server-side as cross-tenant access; no tenant, generation or ticket value is a metric label |
| Shared device | The shell unmounts the app on sign-out; query cache cleared; drafts removed by the SDK |
| Untrusted text | Tenant and department names rendered escaped |
| Session | 30-minute idle timeout (shell config), 8-hour maximum (realm) |
| Supply chain | Integrity on `remoteEntry.js` (manifest) and on every lazy chunk (preset); digest-pinned image, uid 101, no source maps |
| Privacy | Member IDs and roles only. The operator's IP and user agent are visible to a tenant Owner on audit rows (§18 #9) |

---

## 15. Build, configuration, local development and release

### 15.1 Build

| Item | Value |
|---|---|
| Plugin | `pluginPlatform({ role: 'remote', name: 'operator', exposes: { './App': './src/App.tsx' } })` |
| Packages | The three platform packages pinned exactly to one version; `.npmrc` with `NODE_AUTH_TOKEN` (`read:packages`) |
| Scripts | `dev`, `build` (`tsc && rsbuild build`, then the manifest-entry script), `lint`, `arch-lint`, `typecheck`, `test:ci`, `test-browser`, `test-smoke`, `budget`, `metrics-check` |
| Budget (Proposed) | Entry 230 KB, total 270 KB gzip as for sibling remotes; re-measure once TanStack Query is in |
| Image | `nginx-unprivileged` on 8080; `remoteEntry.js` `no-cache`; hashed assets immutable |

The remote has **no runtime configuration of its own** and compiles in nothing environment-specific.

### 15.2 Operator deployment settings (web-shell and platform)

```json
"auth": {
  "idpOrigin": "https://auth.bcbpsolutions.com",
  "operatorRealm": "bcbp-platform",
  "operatorClientId": "platform-web",
  "scopes": ["openid"],
  "idleTimeoutMs": 1800000,
  "redirectPath": "/auth/callback",
  "operatorMfaFreshnessSeconds": 900
}
```

| Need | Owner |
|---|---|
| Operator origin for dev, staging, prod given to IAM; Realm Provisioner sets `PLATFORM_WEB_BASE_URL` (no client exists until then) | web-shell, Realm Provisioner |
| Gateway provider for the platform realm on `/api/v1/operator/*` (**OP-G2**) | Platform edge |
| Ingress `/api`, `/otel`, `/csp-report`, `/config`, `/remotes/operator/`; CSP `form-action` includes the IdP | Platform deployment |
| Manifest entry with integrity | Platform deployment |

### 15.3 Local development

1. `mfe-operator`: `npm run dev` on port 5009 (`strictPort`, CORS open).
2. `mfe-operator`: `npm run mock-api` (Proposed: `scripts/mock-operator-api.mjs`, with gincommon-shaped problems, a stale-version case and an empty-page-with-cursor case).
3. `web-shell`: `DEV_OPERATOR=1 DEV_API_URL=http://localhost:<mock port> npm run dev`. The shell's own dev middleware has no operator stubs.
4. Local Keycloak needs the `bcbp-platform` realm and a `platform-web` client with redirect `http://localhost:5001/auth/callback`. No such realm was found in web-shell's `keycloak/` or `scripts/` (§18 #10).

Standalone (`/` on the remote) is not signed in, so `OperatorGate` shows its notice and calls nothing.

### 15.4 Release

SemVer on §4. Shell upgrades the SDK first, then this remote. Release order: web-shell with the operator deployment → `mfe-operator` image → manifest entry. Rollback is the previous manifest entry; the remote kill switch (`remotes.killSwitch: ["operator"]`) turns the console off.

---

## 16. Testing

Vitest, happy-dom, Testing Library, Playwright. Gate 95% on statements, branches, functions and lines (the suite is rstest, not Vitest; §19.2).

**Test harness note.** `createTestPlatform` always supplies a session context, which an operator never has. Operator component tests set `workspace: { realm: 'bcbp-platform', trial: false, operator: true }` and `config.auth.operatorRealm`, then wrap with their own `PlatformProvider` whose value has **no `context`**.

| Suite | Covers |
|---|---|
| Unit | Every rule both ways; mappers and schema failures; error-code mapping without case; empty-page paging; architecture, no-forbidden-hook and operator-prefix rules; i18n catalogue |
| Integration | Built `remoteEntry.js` through a shell share scope: container name, share keys, no SDK in the bundle, CSS integrity |
| End to end (`mockApi`) | Not-operator makes no request; search and paging; flag save; `409` flag conflict; department system protections; catalogue `409` reading `record_version`; owner reassignment with typed slug; unknown outcome after timeout; step-up with draft restore and no auto-submit; deep link without router state |
| Contract | Adapters against pinned IAM Swagger; W-8 against R&G's pinned OpenAPI 3.1 file (`generations.contract.test.ts`) |
| Browser | Production build under CSP and Trusted Types in three engines; axe |
| Dependencies | `test/unit/dependencies.test.ts`: the platform packages are one exact version matching the peer range, `node_modules`, the lockfile, `VERSIONING.md` and this header; exact pins for the tools the pipeline compares; no floating range; lockfile and `node_modules` agree with `package.json` |
| Shell contract | New `web-shell/test/browser` spec for a real build (`OPERATOR_DIST`, as `ME_DIST`): `useIsOperator` true, `manage:platform` true, no context, no `/me` or `/public` calls |
| Smoke | Image: headers, `remoteEntry.js`, integrity |

---

## 17. Delivery plan

| Step | Content | Can start | Needs before release |
|---|---|---|---|
| 1 | Scaffold, federation, frame, gate, routes, mock API, CI; replaces the shell's stand-in remote | Now | Shell contract spec |
| 2 | Tenant directory and O3 | Now, on mocks | O-8, O-9 merged; O-4 path confirmed |
| 3 | O1 Departments | Now, on mocks | CAT-6a merged; CAT-1/2 shapes |
| 4 | O4 Reassign owner | List now | O-7 contract; O-10 merged |
| 5 | O2 Plans | After Catalog's OpenAPI | CAT-4 reachable by an operator |
| 6 | Integration in staging | After OP-G2 | Real token check (`iss`, `auth_time`, `aud`) |

No release date should be set until OP-G2 has one: until then no platform-realm token reaches the API.

---

## 18. Open items, assumptions and risks

| # | Item | Owner | Blocks |
|---|---|---|---|
| 1 | Gateway provider for the platform realm (OP-G2) | Platform edge | Any real call |
| 2 | O-7 method, path, body, response and error codes | Org & Membership | O4 write |
| 3 | Paths and shapes for O-4, CAT-1, CAT-2, CAT-4, CAT-5, CAT-6a; in particular that CAT-4 is under `/api/v1/operator` (CAT-6 was not, which is why CAT-6a was added) | Catalog Admin, O&M | O1, O2, O3 |
| 4 | Plan and trial-profile field list, types and limits | Catalog Admin | O2 |
| 5 | O-4 semantics: does omitting a key clear the override, are all three flags boolean, are non-allow-listed keys kept | O&M | O3 save |
| 6 | Member names (proposed mesh-only `users:batch` behind O-10) | User Profile, O&M, privacy | Better O4 |
| 7 | May O-7 be used on a tenant that already has an owner | Product, O&M | §8.4 step 8 |
| 8 | Operator MFA freshness: option A, B or C and the window; align the shell's `runtime.json` | Product, AuthZ Enrichment, web-shell | Step-up |
| 9 | Hide operator IP and user agent from tenant readers; label operator rows (`actor_display`) | Privacy, Audit Log | Not the console |
| 10 | Local `bcbp-platform` realm and `platform-web` client | web-shell | Local sign-in |
| 11 | Operator origin per environment | web-shell, platform | Sign-in anywhere |
| 12 | An operator route to read one tenant by ID would remove the `?slug=` lookup (§8.2) | O&M | Nothing |
| 13 | Tenant `status` and `plan` value lists | O&M | Filters |
| 14 | Reconcile this draft with the current `mfe-operator` repository and the IAM screen spec (O1 to O4 wireframes) | mfe-operator | Review |
| 15 | IAM's branches are local, not pushed, reviewed or deployed; contracts can still change | IAM | Adapter freeze |
| 16 | O16 is usable only when (a) the platform realm and the operator path are live (item 1), and (b) the operator edge routes `/api/v1/operator/generations` to R&G (web-shell `operator-deployment.md`). R&G's W-8 change (LLD rev 2.207) is merged on R&G `main` (`7182bf9`; Swagger re-pinned at `998d7fe`, rev 2.208, W-8 unchanged); check it is deployed | R&G, web-shell, platform edge | O16 release |
| 17 | Status for a well-formed `tenant_id` that is not a tenant on W-8 (`400` or `404`); the Swagger fixes only the sentinel and nil uuid as `400` | R&G | Precise O16 error text |
| 18 | Closed 2026-12-18: R&G's Swagger is pinned and W-8 is checked against it. Re-pin when R&G regenerates it (stream media types, replay `200`s, `PACK_UNAVAILABLE` on gate routes; none touches W-8) | mfe-operator | Nothing |

**Main risk.** The console changes other customers' workspaces. The controls are server authorization and audit; the UI adds confirmation, tenant identification and honest handling of unknown outcomes.

## 19. As built (v0.2)

The sections above are the design; this section records what the implementation does differently, and what it learned. Where they disagree, this section is right.

### 19.1 Differences from the design

| Section | Design said | As built |
|---|---|---|
| §3, §15.1 | Expose `src/App.tsx` | `src/app/App.tsx` (the file sits in the `app` layer, inside the lint layers). `src/app/bootstrap/remote.ts` is only the entry Rsbuild needs. |
| §3 | `application/commands/*` and `queries/*` for every action | Only `application/queries/listMembers.ts` (follows empty pages with a cursor, at most 20) and `application/ports/problems.ts` (the `ProblemReader` port the screens use to read problems without touching `infrastructure`). The writes are domain rules (`planFlagSave`, `planOwnerReassign`, …) called from `presentation/features/use*.ts` through `useGuardedMutation`. A command layer would only have forwarded. |
| §3 | `shared/useDraft` | `shared/draft.ts` (`saveDraft`, `readDraft`, `removeDraft`, `draftKey`), over SDK storage. |
| §13 | Metric `outcome` values `success`, `failure`, `conflict`, `unknown` | The SDK registry allows only `success`, `failure` and `error`. A 409 is `failure`; an unknown outcome (timeout, network, 5xx) is `error`. `docs/observability/metrics.md` is the catalogue and a test pins it. |
| §8.3, §8.6 | "Reload and keep my choices" | Keeps only the fields the operator changed; every other field takes the server's current value. Keeping the whole form would silently undo the other operator's change. Applies to flags, plan cards and trial-profile cards. |
| §8.1 | The gate shows a notice | `<main><div role="alert">…`: `role="alert"` on `<main>` is invalid ARIA and left the page with no `main` landmark (axe `aria-allowed-role`, `landmark-one-main`). |
| §6.2 | `PATCH` plans for every plan field | The cards are driven by descriptor tables (`PLAN_FIELDS`, `TRIAL_PROFILE_FIELDS`). `null` is "Unlimited" on a plan and "Inherit from plan" on a trial profile. `feature_set` is read-only. Only the `trial_specific` and `reduced_plan` profiles are editable. |
| §10 | One QueryClient | One per mount, cleared on unmount, `retry: false`. A re-read after a write or a lost race passes `fresh` through the port, which turns request de-duplication off. |
| §15.3 | `mock-operator-api.mjs` "Proposed" | Built: port 5019; special tenants `racy` (every read is answered, then the version moves, so the next save always loses), `flaky` (the first flag save answers 500 but is applied), `sparse` (empty pages that carry a cursor), `gone` (404). |
| §11 | `429`: "Too many requests", honour `retryAfterSeconds` | Done. `ProblemReader.retryAfterSeconds` reads it from the SDK's `ProblemError` (the `Retry-After` header); `ProblemPanel` shows "Try again in N s." beside the message. |
| §13 | One `warn` per failed load or write with route template, `error_code` and request ID | Done in `infrastructure/telemetry/metrics.ts`: `Measurement.finish(outcome, error)` logs `operator load failed` / `operator action failed` with the resource or action, status, `error_code` and `request_id`. The SDK adds the page's route template (`page_route`). A non-problem error logs only its type. Never a message, value or ID of a tenant or user. The SDK logger drops repeats of the same message. |
| §10 | A background refetch that finds a newer version shows "Changed since you opened it" with Reload | **Not built, by choice.** The QueryClient sets `refetchOnWindowFocus: false`, so an open page never refetches behind the operator's back and there is nothing to bannerise. A stale save is caught by the version: the 409 opens `ConflictDialog`, and a restored draft warns when the flags changed meanwhile. Revisit if polling is added. |
| §4.1, §8.1 | The shell provides no frame in the operator deployment; the remote draws the header and navigation | Superseded by web-shell v0.6.0 (#104): the operator deployment draws the sidebar and top bar and sets `html[data-shell-frame="operator"]`; the console then draws only the page and the environment badge. Without the attribute (standalone, the dev harness, a shell before v0.6.0) it still draws its own header and menu. Not in the shell frame: the environment badge in the top bar, a saved collapsed state. |
| §15.1 | — | `public/config/runtime.json` is the image's default (no environment, no sign-in page); `config/runtime.local.json` is the dev server's (`rsbuild dev` and `preview`). |
| §16 | Contract tests "Proposed" | `scripts/contracts.mjs` pins the two IAM Swagger files (`test/contract/swagger/PIN.json`); `contracts:check` fails when the files drift. Routes in neither file (O-4, O-8, O-9, O-10, CAT-6a) are tested against the §6.2 shapes and are named "unconfirmed" in the test titles. |

### 19.2 Tests

| Layer | Where | What |
|---|---|---|
| Unit | `test/unit` | Rules, mappers, problems, `useGuardedMutation`, every screen on stub services, architecture rules (forbidden hooks, routes and APIs, the i18n catalogue, layering) |
| Contract | `test/contract` | Adapters against the pinned Swagger, or the §6.2 shapes where there is none |
| e2e | `test/e2e` | The whole console against the mock API over real HTTP: search and paging, flag save, flag 409, the lost answer, deep link without router state, step-up with draft and no auto-submit, department protections and a 409 that carries `record_version`, owner reassignment with the typed slug, sparse member pages, plan save, nothing outside `/api/v1/operator/` |
| Integration | `test/integration` | The built `remoteEntry.js` through a shell share scope: the container global, only shared modules the shell provides, no SDK bundled, integrity of lazy CSS, images under `assets/`, no environment compiled in, and `./App` rendering as an operator |
| Browser | `test/browser` | Chromium, Firefox and WebKit under the image's CSP and Trusted Types (`server.mjs`), no CSP report, no `/api` or `/otel` request, axe WCAG 2.1 A and AA in both colour schemes (axe cases load the page with `?nocsp`, since an injected script is refused by Trusted Types) |
| Smoke | `test/smoke` | The nginx image: SPA rule, headers, `remoteEntry.js`, the manifest entry's integrity, `runtime.json` |

Coverage gate (v0.4, 350 tests): 98.97 % statements. Unit tests also run axe (WCAG 2.1 A and AA, colour contrast off because happy-dom cannot compute it) on the O16 tab and dialog; the Playwright suite has no identity and cannot reach the tab.

Earlier (v0.2): 98.7 % statements, 96.3 % branches. Bundle (gzip): `remoteEntry.js` 5.8 KB, the remote's JS 78.6 KB, the standalone entry 164.9 KB, largest chunk 67.0 KB; the budgets in `.github/scripts/bundle-budget.mjs` are met.

### 19.3 What the build confirmed or changed in §18

| # | Status |
|---|---|
| 1 | Open. Nothing real can be called until OP-G2. |
| 2, 3 | Built to the §6.2 shapes; O-7 and CAT-4 are in the Swagger files and pinned. O-8, O-9, O-10 and CAT-6a are stated in IAM's reply (Q7 to Q9, Q12) as built on local branches, but are in neither Swagger file, so the tests still call them "unconfirmed" until IAM publishes them. |
| 4 | Plan fields follow `iam-catalog-admin.yaml`; `feature_set` is shown, not edited. |
| 5 | Open, and the console depends on it. The save sends the complete set of overrides, leaving out each flag set to "Plan default", so it relies on **omitting a key clearing its override** (O-4 does not say). A non-allow-listed key is shown read-only and never sent. |
| 6, 12 | Unchanged: members are shown by user ID, tenants are found by `?slug=`. |
| 8 | Handled in `docs/handoff/runtime-config.md`; the window is a placeholder. |
| 10, 11 | Handed off (`docs/handoff/`). |
| 13 | Status and plan are shown as sent; the filters take the plan list from CAT-4 and fall back to free text when it cannot be loaded. |
| 14 | Done by this section. |

Correction to an earlier note: O-4 **does** answer a stale version with `409 optimistic_lock_conflict`, and the version comes from O-9 (IAM reply of 2026-12-04, Q8 and Q10), so the lost-race handling is on a stated contract. What stays open is only that IAM's code is on local branches, not pushed, reviewed or deployed (item 15).

### 19.4 v0.3: O16 and SDK alpha.12

| Item | As built |
|---|---|
| SDK | `frontend-sdk`, `webpack-preset` and `eslint-plugin` `1.0.0-alpha.12`, the version web-shell v0.7.0 pins. One new transitive dev dependency (`web-vitals`); `npm audit --omit=dev` reports none |
| O16 | `GenerationTab` (a tab of `TenantPage`), `generations.http.ts` (`createGenerationsAdapter`, answer checked with a Zod schema), `GenerationsPort` in `OperatorServices.generations`, `planRematerialise`, route `tenants/:tenantId/generation` |
| Problem codes | `VALIDATION_FAILED`, `OPERATOR_REQUIRED`, `ARTEFACT_NOT_FOUND`, `WORKFLOW_STATE_CONFLICT`, `WORKFLOW_ENGINE_UNAVAILABLE` in `problem.ts`; `ProblemReader.invalidFields` reads the paths a `400` rejected |
| Metrics | New `action` value `rematerialise_generation` (`docs/observability/metrics.md`) |
| Mock | `scripts/mock-operator-api.mjs` answers W-8: `202`; generation ids starting `0000` give 404, `ffff` give 409, `eeee` give 503; a bad `tenant_id` or blank ticket gives a 400 with `validationErrors`. The local Envoy sends it to the mock (its `/` route) |
| Contract | `test/contract/swagger/llm-retrieval-generation.yaml` (R&G's whole Swagger, OpenAPI 3.1) is pinned in `PIN.json` with its SHA-256 and the R&G commit (`998d7fe`, rev 2.208); `scripts/contracts.mjs` pins and checks it (`RG_SWAGGER` overrides the source). `generations.contract.test.ts` checks the route, the request, the 202 reader and the declared statuses |
| Status | Built, tested and contract-checked. **Release only when the deployment dependencies in §18 #16 hold**: the platform realm and operator path are live, and the operator edge routes `/api/v1/operator/generations` to R&G |


### 19.5 v0.4: dependencies, look and local stack

| Item | As built |
|---|---|
| npm packages | All at their latest on 2026-12-18 (`npm outdated` empty): `@testing-library/jest-dom` 8, TypeScript 7.1.2 (`@typescript/native` provides `tsc`; `typescript` is the TypeScript 6 API package, bin `tsc6`, for typescript-eslint and other tools), `@playwright/test` 1.66.1, `dependency-cruiser` 18.9.1, Rsbuild, ESLint 10.17 and others. The platform packages stay at `1.0.0-alpha.12`: already the latest, and never newer than web-shell's. `npm audit` reports none |
| Policy as tests | `dependencies.test.ts` (§16). Exact pins stay exact (`@playwright/test`, `dependency-cruiser`, `@opentelemetry/api`, the fonts) |
| Image | Builder `node:26-bookworm` and runtime `nginx-unprivileged:1.31-alpine`, both pinned by digest. Verified on Node 26 and Linux: the image builds, 34 smoke tests pass against it and the unit tests pass in the builder. Trivy reports HIGH and CRITICAL findings in the nginx Alpine packages whose fixes are not in that tag yet; none is in `.trivyignore` (open: re-scan when nginx publishes) |
| Runbook | `.claude/operations.md`: upgrading the platform packages and other dependencies, the Node 26 image check, bumping a base-image digest |
| Look (#10) | web-shell's master CSS owns the tokens: `aura.css` and `daisyAuraBridge.css` are gone, `index.css` is Tailwind's entry, `tailwind.config.js` is the same config as web-shell's (the card shadow is `--shell-card-shadow`), `btnFilter` is added to `theme/styles.ts`, and the drawer and filters follow it |
| Local stack (#10) | `dev/envoy/envoy.yaml` routes `/api/v1/operator/tenants*` to org-membership, `plans*` and `departments` to catalog and anything else (W-8 included) to the mock; it sets the identity headers itself as a fixed development operator. `npm run seed-iam` seeds tenants and members |
