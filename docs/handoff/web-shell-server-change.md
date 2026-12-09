# web-shell `test/browser/server.ts`: serve `OPERATOR_DIST`

`server.ts` builds the `operator` remote from a stand-in (`OPERATOR_ENTRY`, container `__platform_mfe_operator`). To run `operator-contract.spec.ts` it must serve the real build when `OPERATOR_DIST` is set, the way it already does for `REMOTE_DIST` (`remoteBuild`) and `ME_DIST` (`accountBuild`):

1. `const operatorBuild = () => builtRemote('OPERATOR_DIST', OPERATOR_REMOTE)` next to `accountBuild`. It reads `<dist>/remote-manifest-entry.json` (key `operator`) and serves every file under `/remotes/operator/<version>/`.
2. In the operator deployment's manifest, use that build's `entry` and `integrity` instead of `operatorEntryPath` and `operatorIntegrity`; keep `ownerDomain` from the entry (`iam`).
3. Serve the files with the same headers the other real builds get (CORS `*`, `Cross-Origin-Resource-Policy: cross-origin` on `remoteEntry.js`).
4. `operator.spec.ts` gets `|| !!process.env.OPERATOR_DIST` in its `test.skip`, so the stand-in cases do not run against the real build.
5. The operator deployment answers every `/api/v1/operator/*` request with `404`/`{}` and records the path in `operatorApi`. The real console reads on mount (`GET /api/v1/operator/tenants`), so the stand-in's `afterEach` expectation that `operatorApi` is empty must stay in `operator.spec.ts` only.

CI: a job like `Dashboard contract` (`git clone --depth 1 mfe-operator`, `npm ci`, `npm run build`, `OPERATOR_DIST=... npm run test-contract`).
