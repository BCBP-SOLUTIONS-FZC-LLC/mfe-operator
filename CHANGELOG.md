# Changelog

All notable changes to this remote are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html) as [VERSIONING.md](VERSIONING.md) applies it to the runtime contract.

## [Unreleased]

### Added (2026-12-07 — screens, tests and hardening)

- The console: tenant directory and ownerless list, O3 feature-flag overrides, O4 reassign owner, O1 departments, O2 plans and trial profiles, all behind `useGuardedMutation` (step-up with draft restore and no auto-submit; conflict, unknown-outcome, failure and offline handling).
- Domain rules, ports, HTTP adapters (Zod, jitless) and `ProblemReader`; metrics `iam_operator_actions_total`, `iam_operator_loads_total`, `iam_operator_load_duration_seconds`.
- Contract tests against the pinned IAM Swagger (`contracts:check`, `contracts:pin`); e2e on the mock API over HTTP (`test/e2e`); integration of the built `remoteEntry.js` through a shell share scope; Playwright in Chromium, Firefox and WebKit under CSP and Trusted Types with axe; image smoke tests.
- `scripts/mock-operator-api.mjs`, `public/config/runtime.json` (image default), `config/runtime.local.json` (dev).
- `docs/handoff/` (drafts for web-shell and the platform), LLD v0.2 §19 (as built), `ARCHITECTURE.md`.

### Changed

- When the shell draws its own frame in the operator deployment (`html[data-shell-frame="operator"]`), the console draws only the page and the environment badge. web-shell v0.6.0 (#104) sets that attribute and draws the sidebar (Tenants, Ownerless, Departments, Plans) and top bar; its paths match this remote's routes. Needs web-shell v0.6.0 for the frame; an older shell still works, the console draws its own.

### Fixed

- `429` answers now say "Too many requests" and show the wait from `Retry-After` (LLD §11).
- Each failed load or write logs one warning with status, error code and request ID (LLD §13).
- The gate notice was `<main role="alert">`: an invalid role and no `main` landmark. It is now `<main><div role="alert">`.
- Mock API: the `racy` tenant could never lose a race; it now bumps the version after each read.


### Added (2026-12-07 — scaffold, frame and gate)

- Module Federation remote `operator` (`window.__platform_mfe_operator`, exposes `./App`, port 5009), built from `mfe-admin`'s tooling on platform packages `1.0.0-alpha.11`. The expose is `src/app/App.tsx` (LLD §3 and §15.1 said `src/App.tsx`, which sits outside the lint layers).
- `OperatorGate` (no page is mounted for a non-operator), `OperatorLayout` (header, navigation, sign out), routes under `/operator/*` with placeholder pages, per-page error boundary, ESLint rule that bans the tenant-only SDK hooks and `/nav`, ADR 0001.
