# Changelog

All notable changes to this remote are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html) as [VERSIONING.md](VERSIONING.md) applies it to the runtime contract.

## [Unreleased]

### Added (2026-12-14 — Commercial spec alignment)

- **Removed** `custom_branding` from the O3 flag overrides: Commercial spec C-13 says branding is a plan-level setting (`none` / `logo`), edited in the plan (O2), not a tenant flag. Flags are now `sso_enabled` and `require_mfa_all_users`; a stored `custom_branding` override is still shown read-only with the other unlisted keys.
- A **Commercial** link on a tenant's page to `/operator/billing/tenants/:id?slug=…` (the `billing-operator` remote, Commercial spec §4.3, §5.10), moved through the shell with SDK `navigate()`. It shows only when the runtime flag `commercial.operator` is true (off by default: that remote is not deployed yet). The `/nav` import is allowed in `src/infrastructure/federation/` only; the console still moves inside itself with its own router.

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
- The tenant and ownerless lists page one page at a time: **Previous** and **Next**, the range on screen ("Showing 51–100"), and **Rows per page** (25, 50 or 100, kept in the URL as `limit`). The API is cursor-only (no total), so Next is on while a next cursor exists and Previous reads the pages already loaded. Filters and a new page size start again from page 1. `Pagination`, `useTenants(filters, limit)`. *(Previously: a **Load more** button that appended rows.)* The member list on the owner tab keeps **Load more**.
- The tenant and ownerless tables sort by a click on a column header (Name, Slug, Plan, Status, Ownerless since, Created): ascending, descending, then the order the API gave. `aria-sort` and an arrow show it, and `?sort=name&dir=desc` keeps it in the URL. The API has no sort parameter (LLD §6), so it orders **the rows on the page only**, which a note under the table says; a tenant with no ownerless date always sorts last, numbers in names sort in order (1, 2, 10), and a sort asks the API for nothing. `DataTable` takes `sortValue`, `sort` and `onSort`.

### Fixed

- `429` answers now say "Too many requests" and show the wait from `Retry-After` (LLD §11).
- Each failed load or write logs one warning with status, error code and request ID (LLD §13).
- The gate notice was `<main role="alert">`: an invalid role and no `main` landmark. It is now `<main><div role="alert">`.
- Mock API: the `racy` tenant could never lose a race; it now bumps the version after each read.


### Added (2026-12-07 — scaffold, frame and gate)

- Module Federation remote `operator` (`window.__platform_mfe_operator`, exposes `./App`, port 5009), built from `mfe-admin`'s tooling on platform packages `1.0.0-alpha.11`. The expose is `src/app/App.tsx` (LLD §3 and §15.1 said `src/App.tsx`, which sits outside the lint layers).
- `OperatorGate` (no page is mounted for a non-operator), `OperatorLayout` (header, navigation, sign out), routes under `/operator/*` with placeholder pages, per-page error boundary, ESLint rule that bans the tenant-only SDK hooks and `/nav`, ADR 0001.
