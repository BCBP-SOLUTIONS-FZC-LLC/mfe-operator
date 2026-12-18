# mfe-operator
Platform operator console for the Tender Management SaaS: department and plan catalogues, tenant feature-flag overrides, ownerless-workspace recovery and restarting a lost AI generation run (O16). For vendor staff only, on the platform realm.

Module Federation remote `operator`, mounted by web-shell's operator deployment at `/operator/*`.

- Design: [docs/lld/mfe-operator-lld.md](docs/lld/mfe-operator-lld.md). Implementation prompt: [docs/prompt/implementation-prompt.md](docs/prompt/implementation-prompt.md).
- Setup: Node 22 or later (the image builds on Node 26), `export NODE_AUTH_TOKEN=$(gh auth token)` (needs `read:packages`), `npm install`, `npm run dev` (port 5009). Upgrading dependencies: [.claude/operations.md](.claude/operations.md).
- Architecture: [ARCHITECTURE.md](ARCHITECTURE.md). Hand-off to web-shell and the platform: [docs/handoff/](docs/handoff/README.md).
- Status: O1 to O4 and the tenant directory are built; O16 (tenant tab "AI generation", R&G's W-8) is built and checked against R&G's pinned Swagger. It is usable only when (a) the platform realm and operator path are live and (b) the operator edge routes `/api/v1/operator/generations` to R&G (web-shell `operator-deployment.md`); see [LLD §18 #16, §19.4](docs/lld/mfe-operator-lld.md). Platform packages are at `1.0.0-alpha.12`; all other npm packages were at their latest on 2026-12-18.
- Local API: `npm run mock-api` (port 5019), then web-shell with `DEV_OPERATOR=1 DEV_API_URL=http://localhost:5019 npm run dev`.
- Checks: `npm run lint`, `npm run arch-lint`, `npm run typecheck`, `npm run test:ci`, `npm run test:e2e`, `npm run test:integration`, `npm run test:contract`, `npm run budget`.
- Browsers (Chromium, Firefox, WebKit under CSP and Trusted Types, axe): `npx playwright install chromium firefox webkit`, then `npm run test:browser`.
- Image smoke: `docker run -d --rm -p 127.0.0.1:18080:8080 <image>`, then `SMOKE_BASE_URL=http://127.0.0.1:18080 npm run test:smoke` ([test/smoke/README.md](test/smoke/README.md)).
- Contract: [VERSIONING.md](VERSIONING.md). Changes: [CHANGELOG.md](CHANGELOG.md).

## Local stack (Docker)

`docker-compose.yml` runs what the console needs from public or already-pulled images, with no GitHub Packages token:

| Service | Image | Port | Why |
|---|---|---|---|
| `keycloak` | `quay.io/keycloak/keycloak:26.8.1` | 8080 (health on 9000) | The `bcbp-platform` realm with client `platform-web` (public, PKCE S256) and two operators, `ada.lovelace@example.com` and `operator@bcbpsolutions.com`, both with the password `operator` (`dev/keycloak/import/`), with web-shell's `bcbp` sign-in theme (`dev/keycloak/themes/bcbp`, a copy). OTP is not enforced locally |
| `gateway` | `envoyproxy/envoy` | 5019 | The local operator gateway (`dev/envoy/envoy.yaml`): `/api/v1/operator/tenants*` to `org-membership`, `plans*` and `departments` to `catalog`, everything else (including W-8) to `mock-api`. It sets the identity headers itself, as a fixed development operator |
| `mock-api` | `node:26-alpine` | internal | Stands in for the IAM operator routes and R&G's W-8 `POST /v1/operator/generations/:id/rematerialise` (`scripts/mock-operator-api.mjs`), reached through `gateway` |
| `postgres`, `valkey` | `postgres:18-alpine`, `valkey/valkey:8-alpine` | none | Backing stores for the IAM services below |
| `openbao` | `openbao/openbao:latest` | 8200 | Dev mode (in memory, root token `root`). Reachable, but the provisioner cannot log in to it (see below) |
| `catalog` | `ghcr.io/bcbp-solutions-fzc-llc/iam-catalog-admin:sha-5db53b6` (amd64) | none | The real Catalog Admin service; org-membership requires it |
| `org-membership-migrate`, `org-membership` | `ghcr.io/bcbp-solutions-fzc-llc/iam-org-membership:main` (amd64) | 8083 | Migrates, then serves; `/readyz` is `ready`. The operator routes O-8, O-9, O-10 are on IAM's unpushed branches, so this `main` image may not have them |
| `keycloak-init` | the Keycloak image | none | One-shot: creates the master-realm client `realm-provisioner` the provisioner logs in with (development secret) |
| `realm-provisioner` | `ghcr.io/bcbp-solutions-fzc-llc/iam-realm-provisioner:main` (amd64) | 8082 | Runs and migrates; `/healthz` is 200 and its Keycloak check is `ok`. `/readyz` stays 503: it logs in to OpenBao only with Kubernetes auth, which Docker cannot provide. Not used by the console |
| `operator-remote` | `nginxinc/nginx-unprivileged:1.31-alpine` | 5009 | The built remote (`dist/`) behind the image's nginx config |

```bash
npm run build
docker compose up -d
(cd ../web-shell && DEV_OPERATOR=1 DEV_API_URL=http://localhost:5019 npm run dev)   # web-shell runs on the host
```

`npm run seed-iam` fills the IAM stack with tenants and members (idempotent).

Then open http://localhost:5001 and sign in. To try O16, open a tenant and its **AI generation** tab; in the mock a generation id starting `0000` answers 404, `ffff` 409 and `eeee` 503, any other id 202. Ports clash with other projects: web-shell's own `keycloak:dev` also uses 8080 (stop it first, the shell's operator config expects the IdP there), and 5009 may be taken. `KEYCLOAK_PORT`, `MOCK_API_PORT` and `OPERATOR_PORT` override them, but web-shell's operator config allows only `http://localhost:5009` and `http://localhost:8080`.
