# Operator deployment `runtime.json`

The console reads nothing from `runtime.json` itself; the shell and the SDK do. What the operator deployment's file must carry (LLD §15.2):

```json
"auth": {
  "idpOrigin": "https://auth.bcbpsolutions.com",
  "operatorRealm": "bcbp-platform",
  "operatorClientId": "platform-web",
  "scopes": ["openid"],
  "idleTimeoutMs": 1800000,
  "redirectPath": "/auth/callback",
  "operatorMfaFreshnessSeconds": 900
}
```

## `operatorMfaFreshnessSeconds` (LLD §18 #8, open)

Every write in this console goes through step-up (`useStepUp().needed`, and a `403 DENY_MFA_STALE` as the backstop). The SDK decides `needed` from the age of the last MFA, using this window. **The value 900 is a placeholder.** Until Product and AuthZ Enrichment choose between the LLD's options A, B and C and a window, and the shell's `runtime.json` is aligned:

- the console works with any value; a smaller window means more step-up prompts;
- a window longer than the server's makes the UI think the session is fresh and the server answer `DENY_MFA_STALE`; the console handles that the same way (saves the draft, re-authenticates, restores it, and the operator presses Save again), so the failure is one extra round trip, not data loss.

## Commercial link

The tenant page's **Commercial** tab (to the `billing-operator` remote, `/operator/billing/tenants/:id?slug=…`) is hidden unless the operator `runtime.json` sets `"flags": { "commercial_link": true }`. Turn it on in the same release that lists `billing-operator` in the operator manifest (`ownerDomain: commercial`); until then it would lead nowhere. `remotes.killSwitch` containing `billing-operator` hides it again.

## Other settings

| Need | Owner |
|---|---|
| Operator origin per environment given to IAM; the Realm Provisioner sets `PLATFORM_WEB_BASE_URL` (no `platform-web` client exists until then) | web-shell, Realm Provisioner |
| Gateway provider for the platform realm on `/api/v1/operator/*` (**OP-G2**) | Platform edge |
| Ingress for `/api`, `/otel`, `/csp-report`, `/config`, `/remotes/operator/`; CSP `form-action` includes the IdP | Platform deployment |
| Local Keycloak: realm `bcbp-platform`, client `platform-web`, redirect `http://localhost:5001/auth/callback` | web-shell |

The image ships a default `/config/runtime.json` with no environment and no sign-in page (`public/config/runtime.json`); each deployment mounts its own over it.
