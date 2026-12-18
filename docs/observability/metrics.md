# Metrics

The operator console's metrics under the Enterprise Platform Observability Standard (LLD §13). This page is the inventory the code must match: the metrics are defined in `src/infrastructure/telemetry/metrics.ts` and recorded through the platform SDK's `/metrics` (`getServiceMeter`), behind the `OperatorTelemetry` port. `test/unit/metrics/metrics.test.ts` (`npm run metrics-check`) fails when this page, the code and the SDK's rules disagree.

## Tier

| Tier | Used here | Why |
|---|---|---|
| 1 `platform_*` | None | Server, messaging and database metrics; the shell records Core Web Vitals for the page |
| 2 `iam_*` | None | Services must not invent shared metrics |
| 3 `iam_operator_*` | All below | Behaviour only this remote has |

Inside web-shell the SDK takes `domain` from this remote's manifest `ownerDomain` (`iam`) and `service` from its name (`operator`), hence the prefix. It injects `domain`, `service` and `environment` on every point and drops a point that fails its rules. The remote must be in the operator deployment's manifest with `ownerDomain: iam`, or the SDK drops the points and the code logs `operator metrics unavailable` once. Standalone, nothing is exported.

## Inventory

| Metric | Type | Labels (allowed values) | Meaning |
|---|---|---|---|
| `iam_operator_actions_total` | counter | `action` (`save_flags`, `reassign_owner`, `create_department`, `rename_department`, `retire_department`, `restore_department`, `update_plan`, `update_trial_profile`, `rematerialise_generation`), `outcome` (`success`, `failure`, `error`) | Operator writes that finished. `failure` is a rejection (a rule, a 4xx, a lost race); `error` is a fault or an unknown result (5xx, network, timeout) |
| `iam_operator_loads_total` | counter | `resource` (`tenants`, `flags`, `members`, `departments`, `plans`), `outcome` (`success`, `error`) | Data loads that finished, by resource and outcome (`error` is an API, network or timeout fault) |
| `iam_operator_load_duration_seconds` | histogram | `resource` (`tenants`, `flags`, `members`, `departments`, `plans`) | Time from starting a load to its result |

**Outcome vocabulary.** The SDK registry allows only `success`, `failure` and `error` for `outcome`. The LLD §13 also named `conflict` and `unknown`; the SDK would drop those points, so a lost race (`409`) is `failure` and an unknown result (timeout, network, 5xx) is `error`. The screens still tell the operator which one it was.

**Labels never carry** a tenant ID, user ID, slug, department ID, name, path or free text. `action` and `resource` come from closed sets in `domain/events/operator-events.ts`; a new value is added there and on this page in the same change.

Not metrics, on purpose: page views and routes (the SDK names routes by template), per-tenant activity (the server audit log is the record), API latency by route (the SDK `/http` and the services cover it).
