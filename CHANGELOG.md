# Changelog

All notable changes to this remote are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html) as [VERSIONING.md](VERSIONING.md) applies it to the runtime contract.

## [Unreleased]

### Changed (CI)

- `github/codeql-action/upload-sarif` 4.39.6 to 4.39.7 in `ci.yml` and `release.yml` (Dependabot #14, folded in here because its OWASP check cannot read `NVD_API_KEY`).

### Added

- A **Commercial** link on the tenant page to `/operator/billing/tenants/:tenantId?slug=<slug>`, through the SDK's `navigate('billing-operator', …)` (Commercial spec §4.3, COM-FE-Q1). It is the one move out of this remote, so `TenantPage.tsx` is exempt from the `frontend-sdk/nav` import ban. It is hidden unless the deployment's `runtime.json` sets `flags.commercial_link` to `true` (web-shell's operator config, once its manifest lists `billing-operator`) and `billing-operator` is not on the kill switch, so there is no dead tab before then.

### Changed (contract)

- Re-pinned R&G's Swagger to R&G `998d7fe` (LLD rev 2.208, sha256 `6bd4e52…`). W-8 is unchanged and `generations.contract.test.ts` passes without edits; the other changes are drafting routes, replay `200`s and `section_version_no`, none of which this remote calls.

### Added (contract)

- R&G's Swagger (`llm-retrieval-generation.yaml`, OpenAPI 3.1, R&G `7182bf9`) is pinned in `test/contract/swagger/PIN.json` and `scripts/contracts.mjs` pins and checks it (`RG_SWAGGER` sets the source; a missing source is skipped). `generations.contract.test.ts` checks W-8: the route, the request against `RematerialiseRequest` (bounds the form enforces, no undeclared field), the 202 reader and the declared error statuses and codes. A change to W-8 in a re-pin now fails a test.

### Changed (docs, v0.4)

- LLD v0.4 (header, §12, §16, new §19.5), README, ARCHITECTURE (Look, Dependencies) and `.claude/CLAUDE.md` record the dependency update, the master-CSS look and the Envoy local stack from #10, the dependency tests and the Node 26 image check.

### Added (docs)

- `.claude/operations.md`: the runbook for upgrading the platform packages and other dependencies, including the Node 26 image build, smoke and Trivy steps. `.github/dependabot.yml` already pointed at it and the file did not exist.

### Changed (image)

- The builder base `node:26-bookworm` to digest `sha256:6b66aa7…` (the current tag). The runtime base `nginx-unprivileged:1.31-alpine` is unchanged: its tag has no newer digest, and Trivy reports HIGH and CRITICAL findings in its Alpine packages (busybox, brotli-libs and others) with fixes not yet in that image; they are not accepted in `.trivyignore`, so re-scan when nginx publishes one.

### Added (dependency tests)

- `test/unit/dependencies.test.ts` (49 checks): the three platform packages are one exact version and match the peer range, `node_modules`, the lockfile, `VERSIONING.md` and the LLD header; the tools the pipeline compares are exact pins; no floating range; the TypeScript aliases, React majors, Node engine and `happy-dom` override hold; the lockfile root matches `package.json` and every installed direct dependency matches its pin or major.

### Changed (dependencies, 2026-12-18)

- npm packages to their latest: `@playwright/test` 1.64.1 → 1.66.1, `dependency-cruiser` 18.7.0 → 18.9.1, `@fontsource-variable/geist` 5.3.0 → 5.3.1 and `inter` 5.3.0 → 5.3.2 (all exact pins), `@testing-library/jest-dom` 7 → 8 (major), TypeScript 7 (`@typescript/native`) 7.0 → 7.1.2, `@rsbuild/core` 2.3.10, `eslint` 10.17, `typescript-eslint` 8.76, `@tanstack/react-query` 5.108.8, `react-router-dom` 7.18.8, `postcss` 8.5.35, `@testing-library/user-event` 14.6.15, `@types/node` 26.6.12, `@types/react` 19.3.4. The platform packages stay at `1.0.0-alpha.12` (already the latest, and never newer than web-shell's). Typecheck, lint, arch-lint, 301 tests, build, bundle budget and the Playwright suite in three engines pass; `npm audit` reports 0 vulnerabilities.

### Added (O16, restart a lost generation run)

- A tenant tab "AI generation" (`/operator/tenants/:id/generation`, `manage:platform`): generation id, ticket reference and optional reason, a confirm dialog naming the tenant and ticket, and R&G's W-8 `POST /v1/operator/generations/:id/rematerialise` with `tenant_id` in the **body** (never `x-tenant-id`). Mock handler in `scripts/mock-operator-api.mjs`. Contract agreed with R&G on 2026-12-18 and now in R&G's pinned Swagger (LLM-FE-Q4); usable once the platform realm is live and the operator edge routes `/api/v1/operator/generations` to R&G.

### Changed (docs)

- LLD v0.3 (O16: §2, §3, §4.3, §6, §7, §8.7, §14, §18 #16 to #18, §19.4), README, ARCHITECTURE and a new `.claude/CLAUDE.md` (project guide: status, commands, layers, rules, checklist) for O16 and `1.0.0-alpha.12`.
- LLD (§6, §16, §18 #16 to #18, §19.4), README, ARCHITECTURE and `.claude/CLAUDE.md`: O16's deployment dependency is the platform realm plus the operator edge routing `/api/v1/operator/generations` to R&G; R&G's W-8 change is merged on R&G `main`.

### Changed (dependencies)

- Platform packages `frontend-sdk`, `webpack-preset` and `eslint-plugin` 1.0.0-alpha.11 → 1.0.0-alpha.12 (what web-shell v0.7.0 uses).

### Changed (style)

- The pages take web-shell's master CSS and one shared look: `aura.css` and `daisyAuraBridge.css` lose the token and shadow definitions the master now owns (`index.css` shrinks to the base layer), `tailwind.config.js` becomes the same Tailwind config as web-shell's (Aura tokens by name, values from the master CSS; the card shadow is `--shell-card-shadow`), and `theme/styles.ts` gains `btnFilter`. The filter drawer, `EditorCard`, the departments page and the layout follow it (`Drawer`, `FilterDrawer`, `TenantFilters`). No change to the remote's contract with web-shell.

### Added (local stack)

- `dev/envoy/envoy.yaml` routes `/api/v1/operator/tenants*` to org-membership, `plans*` and `departments` to catalog and anything else to the mock API. Like the production gateway it overwrites the identity headers (a fixed development operator; the token is not validated). Local only.
- `npm run seed-iam` (`scripts/seed-iam.mjs`): seeds the local IAM stack with tenants and members, idempotent.

### Added (CI)

- OWASP Dependency-Check on `package-lock.json` (production dependencies, blocking at CVSS 7) as `validate-dependencies.yml`, run by `ci.yml` and `release.yml` and gating push and release, as in mfe-workflow-designer. Needs the secret `NVD_API_KEY`; suppressions only through `config/dependency-check-suppressions.xml` (reason, owner, expiry).

### Added (2026-12-07 — screens, tests and hardening)

- The console: tenant directory and ownerless list, O3 feature-flag overrides, O4 reassign owner, O1 departments, O2 plans and trial profiles, all behind `useGuardedMutation` (step-up with draft restore and no auto-submit; conflict, unknown-outcome, failure and offline handling).
- Domain rules, ports, HTTP adapters (Zod, jitless) and `ProblemReader`; metrics `iam_operator_actions_total`, `iam_operator_loads_total`, `iam_operator_load_duration_seconds`.
- Contract tests against the pinned IAM Swagger (`contracts:check`, `contracts:pin`); e2e on the mock API over HTTP (`test/e2e`); integration of the built `remoteEntry.js` through a shell share scope; Playwright in Chromium, Firefox and WebKit under CSP and Trusted Types with axe; image smoke tests.
- `scripts/mock-operator-api.mjs`, `public/config/runtime.json` (image default), `config/runtime.local.json` (dev).
- `docs/handoff/` (drafts for web-shell and the platform), LLD v0.2 §19 (as built), `ARCHITECTURE.md`.

### Changed

- When the shell draws its own frame in the operator deployment (`html[data-shell-frame="operator"]`), the console draws only the page and the environment badge. web-shell v0.6.0 (#104) sets that attribute and draws the sidebar (Tenants, Ownerless, Departments, Plans) and top bar; its paths match this remote's routes. Needs web-shell v0.6.0 for the frame; an older shell still works, the console draws its own.
- The pages take web-shell's look: the dashboard's page area (canvas, `p-4 md:p-6`, Inter first), its card (`rounded-[18px]`, `shadow-dash` as mfe-dashboard defines it, which the shell restyles per theme), data table, fields, buttons and page title, from `src/presentation/theme/styles.ts` (a copy of mfe-dashboard's). Filters, tenant tabs and the flag and owner editors sit in cards. daisyUI stays for dialogs, alerts, tabs and the small tables in dialogs.
- The tenant and ownerless lists' filters open from a **Filters** button (with the count of filters on) in a side drawer, as mfe-admin's audit filters do: Search, then Refine (status, plan, ownerless only), with **Apply filters** and **Clear**. They apply on demand, no longer as you type; the URL still holds them. `Drawer`, `FilterDrawer`, `TenantFilters`. The environment badge is now a small chip in the viewport's bottom corner, so it never covers a page's own controls.
- Every page title has a one-line sub-text under it in the muted page-subtitle style, as mfe-admin's pages do (Tenants, Ownerless, Departments, Plans, a plan, a tenant's header, Page not found); new strings `page.*.subtitle` and `plans.subtitle`.
- Dependency bumps (replace Dependabot PRs 2, 3 and 4): the `node:26-bookworm` base image to digest `sha256:9f86aa4…`, `actions/setup-node` 7.1.0 → 7.2.0 and `github/codeql-action/upload-sarif` 4.39.4 → 4.39.5, in `ci.yml`, `release.yml`, `validate-quality.yml` and `validate-test.yml`. No change to the image's contract with web-shell.

### Fixed

- `429` answers now say "Too many requests" and show the wait from `Retry-After` (LLD §11).
- Each failed load or write logs one warning with status, error code and request ID (LLD §13).
- The gate notice was `<main role="alert">`: an invalid role and no `main` landmark. It is now `<main><div role="alert">`.
- Mock API: the `racy` tenant could never lose a race; it now bumps the version after each read.


### Added (2026-12-07 — scaffold, frame and gate)

- Module Federation remote `operator` (`window.__platform_mfe_operator`, exposes `./App`, port 5009), built from `mfe-admin`'s tooling on platform packages `1.0.0-alpha.11`. The expose is `src/app/App.tsx` (LLD §3 and §15.1 said `src/App.tsx`, which sits outside the lint layers).
- `OperatorGate` (no page is mounted for a non-operator), `OperatorLayout` (header, navigation, sign out), routes under `/operator/*` with placeholder pages, per-page error boundary, ESLint rule that bans the tenant-only SDK hooks and `/nav`, ADR 0001.
