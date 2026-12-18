# Versioning

This repository is a **deployed micro-frontend remote**, not an npm library. `package.json` is `"private": true`; its `name` (`mfe-operator`) identifies the repository. The versioned artifacts are the container image `ghcr.io/bcbp-solutions-fzc-llc/mfe-operator` and the release `dist` tarball. SemVer applies to the **runtime contract** with web-shell and the platform (LLD §4).

| Change | Version |
|---|---|
| Renaming the container (`operator`) or its global (`__platform_mfe_operator`); removing `./App` or adding a required prop; a route removed or renamed; `ownerDomain` changed; a metric renamed or removed (`docs/observability/metrics.md`) | **MAJOR** |
| A new route, screen, permission key the shell must grant, shared SDK subpath, or metric label value | **MINOR** |
| Fixes and changes inside a screen with no contract effect | **PATCH** |

The contract, in full, is `docs/lld/mfe-operator-lld.md` §4:

- **Container:** name `operator`, `remoteEntry.js`, `var __platform_mfe_operator` defined synchronously, `exposes['./App']`.
- **Routes:** `/operator/{tenants,tenants/:tenantId/flags,tenants/:tenantId/owner,ownerless,departments,plans,plans/:code}`; standalone `/`.
- **Platform packages:** `webpack-preset`, `eslint-plugin` and `frontend-sdk` are equal, and never newer than web-shell's.
- **Release assets:** `mfe-operator_vX.Y.Z_dist.tar.gz`, `mfe-operator_vX.Y.Z_remote-manifest-entry.json` (`entry`, `version`, `ownerDomain` `iam`, sha384 `integrity`), `checksums.txt`, `provenance.slsa.json`, `sbom.cyclonedx.json`.
- **Metrics:** names, labels and label values in `docs/observability/metrics.md`.

## Compatibility

| mfe-operator | Container / manifest key | Platform packages | Needs web-shell |
|---|---|---|---|
| *next* (`main`) | `operator` | `1.0.0-alpha.12` | v0.7.0 or later (alpha.12; alpha.11, operator deployment, the `/operator/*` route and the shell frame); earlier alpha.11 shells work but show the console's own header |

See [CHANGELOG.md](CHANGELOG.md) for what each release changed.
