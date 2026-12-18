# Operations

## Upgrading the Platform Packages

`@bcbp-solutions-fzc-llc/frontend-sdk`, `webpack-preset` and `eslint-plugin` move together, by hand, never one at a time and never newer than web-shell's (Dependabot ignores them on purpose: the preset's `SdkVersionPlugin` fails the build on a mismatch).

1. Find web-shell's version: `grep bcbp-solutions-fzc-llc ../web-shell/package.json`. Use that version, not a newer one. Newest published: `gh api /orgs/bcbp-solutions-fzc-llc/packages/npm/frontend-sdk/versions --jq '.[].name' | head`.
2. `export NODE_AUTH_TOKEN=$(gh auth token)` (needs `read:packages`).
3. In `package.json` set all three to the same exact version (no `^` or `~`) and the SDK peer to `^<version>`.
4. `npm install`.
5. Update the version text that a test compares: `VERSIONING.md` (compatibility table, "Needs web-shell"), the LLD header (`**\`<version>\`**`), `.claude/CLAUDE.md` and the README status line.
6. Read the SDK and preset changelogs for removed hooks or changed imports (`useIsOperator`, `useStepUp`, `useBeforeAuthRedirect`, `createApiClient`, `createTestPlatform`). Fix what breaks.
7. Run: `npm run typecheck && npm run lint && npm run arch-lint && npm run test:ci && npm run build && npm run budget`, then `npx playwright test` (install browsers first: `npx playwright install chromium firefox webkit`).
8. `test/unit/dependencies.test.ts` fails if the three differ, if the peer range, `node_modules`, the lockfile, `VERSIONING.md` or the LLD header disagree.
9. CHANGELOG entry under Unreleased (a CI check requires it). Check the Needs-web-shell row of VERSIONING.md against the shell release that pins this version.

## Upgrading other dependencies

Dependabot opens weekly npm and Docker PRs. For a manual sweep: `npm outdated`, then `npm install <pkg>@latest` (keep the exact pins exact: `@playwright/test`, `dependency-cruiser`, `@opentelemetry/api` and the fonts), then the same checks as above. Also run the image on Node 26 as CI does:

```bash
docker build --secret id=npm_token,env=NODE_AUTH_TOKEN -t mfe-operator:check .
docker run -d --rm -p 127.0.0.1::8080 mfe-operator:check   # note the port: docker port <id> 8080
SMOKE_BASE_URL=http://127.0.0.1:<port> npm run test:smoke
trivy image --severity HIGH,CRITICAL --ignorefile .trivyignore mfe-operator:check
```

Base images are pinned by digest (`Dockerfile`; CI refuses a floating tag). To bump one, take the digest of the tag you want (`docker pull <image>:<tag>; docker inspect --format '{{index .RepoDigests 0}}' <image>:<tag>`), edit the `FROM` line, rebuild and rerun the smoke tests. A Trivy finding in the pinned nginx base with no patched tag yet goes in `.trivyignore` only with an expiry (see that file); do not add one without checking that no newer base exists.
