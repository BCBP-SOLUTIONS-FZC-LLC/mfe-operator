# Hand-off to web-shell and the platform

Drafts for repositories this one must not change. Nothing here is applied; each file says who takes it.

| File | For | What it is |
|---|---|---|
| [web-shell-operator-contract.spec.ts](web-shell-operator-contract.spec.ts) | web-shell `test/browser` | The joint run: the shell's operator deployment loading the **real** `mfe-operator` build (`OPERATOR_DIST`), as `ME_DIST` does for `mfe-me` |
| [web-shell-server-change.md](web-shell-server-change.md) | web-shell `test/browser/server.ts` | The few lines `server.ts` needs to serve `OPERATOR_DIST` in place of its stand-in |
| [manifest-entry.md](manifest-entry.md) | Platform deployment | The manifest entry `npm run build` writes, and how it is published |
| [runtime-config.md](runtime-config.md) | web-shell, Platform deployment | `auth.operatorMfaFreshnessSeconds` and the other operator settings (LLD §15.2, §18 #8) |

What cannot be handed over as a file is in the final report's blocker list: the operator-realm gateway provider (OP-G2), the `bcbp-platform` realm and `platform-web` client in local Keycloak, and the operator origin per environment.
