# mfe-operator

Platform operator console: a Module Federation remote (`operator`, `window.__platform_mfe_operator`, owner domain `iam`) that web-shell's operator deployment mounts at `/operator/*`. Vendor staff only, platform realm. Read [ARCHITECTURE.md](../ARCHITECTURE.md) first, then [the LLD](../docs/lld/mfe-operator-lld.md) (§19 records where the build differs from the design and wins).

## Status

- Built: tenant directory, ownerless list, O1 departments, O2 plans and trial profiles, O3 feature flags, O4 reassign owner.
- **O16** (tenant tab "AI generation", R&G W-8) is built and checked against R&G's pinned Swagger. It works only when the platform realm is live and the operator edge routes `/api/v1/operator/generations` to R&G (LLD §18 #16).
- Platform packages (`frontend-sdk`, `webpack-preset`, `eslint-plugin`) are pinned exactly at `1.0.0-alpha.12`, never newer than web-shell's. Everything else was at its latest on 2026-12-18. `tsc` is TypeScript 7.1 (`@typescript/native`); `tsc6` is the TypeScript 6 API for tools.

## Commands

`npm run dev` (5009) · `npm run mock-api` (5019) · `npm run typecheck` · `npm run lint` · `npm run arch-lint` · `npm run test:ci` (rstest + coverage gate, 95%) · `npm run build` · `npm run contracts:check`.
Install needs `export NODE_AUTH_TOKEN=$(gh auth token)` (GitHub Packages, `read:packages`).

## Layers

`presentation → application → domain`; `infrastructure` implements domain ports; `app/providers/composition.ts` is the only wiring point. `presentation` never imports `infrastructure` or the SDK's problem types (it uses `ProblemReader`). Enforced by `npm run arch-lint`.

New screen checklist: port in `domain/repositories/ports.ts` → adapter in `infrastructure/api/*.http.ts` (Zod DTO in `dto.ts`) → service in `presentation/features/services.tsx` and `composition.ts` → pure rule in `domain/rules/operator-rules.ts` → page → route in `app/routes/index.tsx` → strings in `locales/en.json` → stub in `test/fixtures/services.tsx` → tests → CHANGELOG → LLD.

## Rules that are easy to break

- Every write goes through `useGuardedMutation` (step-up, draft restore, never auto-submit, unknown-outcome handling). Restore the draft in the screen (see `OwnerTab`, `GenerationTab`).
- Every route template starts with `/v1/operator/`; no `delete`. **Never** set identity headers (`x-tenant-id`, `x-user-id`, …): the SDK drops them and a lint rule flags them. R&G's W-8 takes `tenant_id` in the body.
- Never show a server's `detail`: map `errorCode` to a catalogue key in `infrastructure/api/problem.ts` and `locales/en.json`.
- Metric labels are fixed vocabularies (`domain/events/operator-events.ts`); never tenant, user or generation ids. A new action must also go in `docs/observability/metrics.md` and the LLD §13 list (a test compares them).
- Zod runs jitless (CSP forbids `eval`). No `dangerouslySetInnerHTML`, raw storage or console output (tests forbid them).
- A new catalogue string goes in `en.json` only; a test checks it.

## Look

web-shell's master CSS owns the tokens. `src/app/styles/index.css` is Tailwind's entry only; `tailwind.config.js` must stay identical to web-shell's; use the class strings in `presentation/theme/styles.ts` (card, table, fields, buttons, `btnFilter`) rather than new colours or shadows.

## Tests

`test/unit` (stub services), `test/e2e` (mock API over real HTTP), `test/contract` (pinned IAM Swagger, and R&G's OpenAPI 3.1 file for W-8; re-pin with `npm run contracts:pin` after reading the diff), `test/integration` (built remote), `test/browser` (Playwright, no identity), `test/smoke` (image), `test/unit/dependencies.test.ts` (platform packages equal and exact, pins, lockfile in sync; it fails if `VERSIONING.md` or the LLD header disagree with `package.json`). Unit tests run axe on new screens (colour contrast is off in happy-dom). Update the mock (`scripts/mock-operator-api.mjs`) and the e2e journey with any new route.

## Before a PR

typecheck, lint, arch-lint, `test:ci`, build all pass; CHANGELOG entry under Unreleased (a CI check requires it); update the LLD (new section plus §19) and README/ARCHITECTURE if structure changes. Commits end with the Co-Authored-By line from the session.

Dependency upgrades, the Node 26 image check and base-image bumps: [operations.md](operations.md).
