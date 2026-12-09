# Security Policy

## Supported Versions

| Version | Supported |
|---------|-----------|
| 1.x     | ✅ Active |

Older major versions are not patched. Deploy the latest 1.x image.

## Reporting a Vulnerability

**Do not open a public GitHub issue for security vulnerabilities.**

Email: vijay@bcbpsolutions.com
Subject: `[mfe-operator] Security vulnerability`

Include in your report:
- Description of the vulnerability and the affected component (operator UI, session handling, Module Federation expose, static hosting)
- Steps to reproduce
- Potential impact (token leakage, XSS, open redirect, untrusted remote load, privilege escalation)
- Suggested fix or patch (if any)

### Response timeline

| Step | Target |
|------|--------|
| Initial acknowledgement | 48 hours |
| Severity assessment | 5 business days |
| Patch release (critical/high) | 14 days |
| Public disclosure | After patch ships |

We follow responsible disclosure. Reporters will be credited in release notes unless anonymity is requested.

## Scope

Areas of particular sensitivity in this remote:

- **Sign-in origin** — `auth.signInUrl` in the environment's `/config/runtime.json` is where standalone logout sends the browser (validated by the SDK: `https`, or `http` only for local, dev and test). Nothing environment-specific is compiled in.
- **Module Federation** — this build exposes `./App` as `operator`. The host executes that module in the host origin.
- **Build-time configuration** — `PUBLIC_*` values are compiled into the static bundle and are public in the browser.
