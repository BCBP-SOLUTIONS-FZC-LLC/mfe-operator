# mfe-operator
Platform operator console for the Tender Management SaaS: department and plan catalogues, tenant feature-flag overrides and ownerless-workspace recovery. For vendor staff only, on the platform realm.

Module Federation remote `operator`, mounted by web-shell's operator deployment at `/operator/*`.

- Design: [docs/lld/mfe-operator-lld.md](docs/lld/mfe-operator-lld.md). Implementation prompt: [docs/prompt/implementation-prompt.md](docs/prompt/implementation-prompt.md).
- Setup: `export NODE_AUTH_TOKEN=$(gh auth token)` (needs `read:packages`), `npm install`, `npm run dev` (port 5009).
- Architecture: [ARCHITECTURE.md](ARCHITECTURE.md). Hand-off to web-shell and the platform: [docs/handoff/](docs/handoff/README.md).
- Local API: `npm run mock-api` (port 5019), then web-shell with `DEV_OPERATOR=1 DEV_API_URL=http://localhost:5019 npm run dev`.
- Checks: `npm run lint`, `npm run arch-lint`, `npm run typecheck`, `npm run test:ci`, `npm run test:e2e`, `npm run test:integration`, `npm run test:contract`, `npm run budget`.
- Browsers (Chromium, Firefox, WebKit under CSP and Trusted Types, axe): `npx playwright install chromium firefox webkit`, then `npm run test:browser`.
- Image smoke: `docker run -d --rm -p 127.0.0.1:18080:8080 <image>`, then `SMOKE_BASE_URL=http://127.0.0.1:18080 npm run test:smoke` ([test/smoke/README.md](test/smoke/README.md)).
- Contract: [VERSIONING.md](VERSIONING.md). Changes: [CHANGELOG.md](CHANGELOG.md).
