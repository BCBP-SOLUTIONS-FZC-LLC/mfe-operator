// A mock of the operator API for local development (LLD §15.3). In-memory, no authentication, CORS open.
//   npm run mock-api            listens on 5019 (PORT overrides)
//   web-shell: DEV_OPERATOR=1 DEV_API_URL=http://localhost:5019 npm run dev
// Routes in no Swagger file (tenant list, flag read, members, department list) follow LLD §6.2.
// Special tenants (by slug) exercise the awkward cases:
//   racy      every flag read is answered, then bumps record_version, so the save that follows always loses the race (409)
//   flaky     the first flag save answers 500 but IS applied: the outcome is unknown, a re-read shows it
//   sparse    its member list has empty pages that still carry next_cursor
//   gone      answers 404 tenant_not_found
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'

const PORT = Number(process.env.PORT ?? 5019)
const now = () => new Date().toISOString()

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const tenants = [
  ['acme', 'Acme Ltd', 'pro', 'active', false], ['globex', 'Globex', 'starter', 'trial', false], ['initech', 'Initech', 'enterprise', 'active', true],
  ['umbrella', 'Umbrella Corp', 'pro', 'past_due', true], ['racy', 'Racy Race Ltd', 'pro', 'active', false], ['flaky', 'Flaky Services', 'starter', 'active', false],
  ['sparse', 'Sparse Members Co', 'pro', 'active', true], ['gone', 'Gone Inc', 'pro', 'active', false],
  ['stark-industries', 'Stark Industries', 'enterprise', 'active', false], ['wayne-enterprises', 'Wayne Enterprises', 'enterprise', 'active', true],
  ['wonka', 'Wonka Industries', 'pro', 'trial', true], ['hooli', 'Hooli', 'enterprise', 'suspended', false], ['pied-piper', 'Pied Piper', 'starter', 'trial', false],
  ['soylent', 'Soylent Corp', 'pro', 'past_due', true], ['cyberdyne', 'Cyberdyne Systems', 'enterprise', 'active', false], ['tyrell', 'Tyrell Corp', 'pro', 'active', true],
  ['vandelay', 'Vandelay Imports', 'starter', 'suspended', false], ['oscorp', 'Oscorp', 'pro', 'trial', false],
  ...Array.from({ length: 60 }, (_, i) => [`bulk-${i + 1}`, `Bulk Tenant ${i + 1}`, 'starter', 'active', false]),
].map(([slug, name, plan, status, ownerless], i) => ({
  id: uuid(i + 1), slug, name, plan, status, created_at: `2026-0${(i % 9) + 1}-15T09:00:00Z`,
  ownerless_since: ownerless ? '2026-12-01T08:00:00Z' : undefined,
  flags: slug === 'acme' ? { sso_enabled: true } : {}, version: 1, flakyDone: false,
}))
const memberIds = Array.from({ length: 12 }, (_, i) => uuid(1000 + i))
const departments = [
  { id: 'd-1', code: 'LEGAL', name: 'Legal', is_system: false, is_active: true, record_version: 1 },
  { id: 'd-2', code: 'FINANCE', name: 'Finance', is_system: true, is_active: true, record_version: 1 },
  { id: 'd-3', code: 'OLDOPS', name: 'Old Operations', is_system: false, is_active: false, record_version: 2 },
  { id: 'd-4', code: 'PROCUREMENT', name: 'Procurement', is_system: true, is_active: true, record_version: 1 },
  { id: 'd-5', code: 'PEOPLEOPS', name: 'Human Resources', is_system: true, is_active: true, record_version: 1 },
  { id: 'd-6', code: 'IT', name: 'Information Technology', is_system: false, is_active: true, record_version: 3 },
  { id: 'd-7', code: 'OPS', name: 'Operations', is_system: false, is_active: true, record_version: 1 },
  { id: 'd-8', code: 'MKTG', name: 'Marketing', is_system: false, is_active: false, record_version: 2 },
  { id: 'd-9', code: 'RND', name: 'Research and Development', is_system: false, is_active: true, record_version: 1 },
]
const limits = (v, o = {}) => ({ record_version: v, tender_limit: null, workflow_template_limit: null, api_rate_limit_rps: null, api_request_budget_monthly: null, llm_token_quota_monthly: null, ...o })
const plans = ['starter', 'pro', 'enterprise'].map((code, i) => ({
  code, record_version: 1, display_name: code[0].toUpperCase() + code.slice(1), tender_limit: [5, 50, null][i], workflow_template_limit: [3, 20, null][i],
  api_rate_limit_rps: [5, 20, 100][i], api_request_budget_monthly: [10000, 500000, null][i], llm_token_quota_monthly: [100000, 2000000, null][i],
  audit_query_window_days: [30, 365, 730][i], trial_duration_days: 14, model_tier: ['basic', 'standard', 'premium'][i],
  custom_branding: ['none', 'logo', 'logo'][i], sso_enabled: i > 0, feature_set: { beta_reports: i > 0 },
  trial_profiles: { trial_specific: limits(1, { tender_limit: 2 }), reduced_plan: limits(1), full_plan: limits(1), custom: limits(1) },
}))

const TYPES = {
  400: ['bad-request', 'Bad request', 'BAD_REQUEST'], 403: ['forbidden', 'Forbidden', 'FORBIDDEN'], 404: ['not-found', 'Not found', 'NOT_FOUND'],
  405: ['method-not-allowed', 'Method not allowed', 'METHOD_NOT_ALLOWED'], 409: ['conflict', 'Conflict', 'CONFLICT'],
  503: ['service-unavailable', 'Service unavailable', 'SERVICE_UNAVAILABLE'], 422: ['business-rule-violation', 'Business rule violation', 'BUSINESS_RULE_VIOLATION'], 500: ['internal-error', 'Internal error', 'INTERNAL_ERROR'],
}
function send(res, status, body, extra = {}) {
  res.writeHead(status, { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json', 'x-request-id': randomUUID(), ...extra })
  res.end(body === undefined ? undefined : JSON.stringify(body))
}
function problem(res, status, errorCode, detail, extension = {}) {
  const [slug, title, code] = TYPES[status]
  send(res, status, { type: `https://errors.company.com/platform/${slug}`, title, status, detail, errorCode: errorCode ?? code, timestamp: now(), traceId: randomUUID().replaceAll('-', ''), ...extension })
}
const readBody = (req) => new Promise((resolve) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => { try { resolve(s ? JSON.parse(s) : {}) } catch { resolve(undefined) } }) })
const page = (all, q, key = (x) => x.id) => {
  const limit = Math.min(100, Math.max(1, Number(q.get('limit') ?? 50)))
  const start = q.get('cursor') ? all.findIndex((x) => key(x) === q.get('cursor')) + 1 : 0
  const items = all.slice(start, start + limit)
  return { items, next_cursor: start + limit < all.length ? key(items[items.length - 1]) : undefined }
}
const view = (t) => ({ id: t.id, slug: t.slug, name: t.name, plan: t.plan, status: t.status, ownerless_since: t.ownerless_since, created_at: t.created_at })
const FLAGS = ['sso_enabled', 'custom_branding', 'require_mfa_all_users']

async function handle(req, res) {
  const url = new URL(req.url, 'http://x')
  const path = url.pathname.replace(/^\/api/, '')
  const q = url.searchParams
  let m
  if (req.method === 'OPTIONS') return send(res, 204)
  if (!path.startsWith('/v1/operator/')) return problem(res, 404, 'ROUTE_NOT_FOUND', 'no such route')

  if (req.method === 'GET' && path === '/v1/operator/tenants') {
    let list = tenants.filter((t) => t.slug !== 'gone' || q.get('q') === 'gone')
    if (q.get('ownerless') === 'true') list = list.filter((t) => t.ownerless_since)
    if (q.get('status')) list = list.filter((t) => t.status === q.get('status'))
    if (q.get('plan')) list = list.filter((t) => t.plan === q.get('plan'))
    if (q.get('q')) list = list.filter((t) => `${t.name} ${t.slug}`.toLowerCase().includes(q.get('q').toLowerCase()))
    const p = page(list, q)
    return send(res, 200, { items: p.items.map(view), next_cursor: p.next_cursor })
  }

  if ((m = path.match(/^\/v1\/operator\/tenants\/([^/]+)\/(feature-flags|members|reassign-owner)$/))) {
    const t = tenants.find((x) => x.id === m[1])
    if (!t || t.slug === 'gone') return problem(res, 404, 'tenant_not_found', 'unknown or offboarded tenant')
    if (m[2] === 'feature-flags' && req.method === 'GET') {
      const answer = { tenant_id: t.id, feature_flags: t.flags, record_version: t.version, updated_at: now() }
      if (t.slug === 'racy') t.version += 1
      return send(res, 200, answer)
    }
    if (m[2] === 'feature-flags' && req.method === 'PATCH') {
      const b = await readBody(req)
      if (!b || typeof b.record_version !== 'number' || b.record_version < 1 || typeof b.feature_flags !== 'object') return problem(res, 400, 'validation_error', 'record_version and feature_flags are required')
      const bad = Object.keys(b.feature_flags).find((k) => !FLAGS.includes(k))
      if (bad) return problem(res, 400, 'unknown_feature_flag', `unknown flag ${bad}`)
      if (Object.values(b.feature_flags).some((v) => typeof v !== 'boolean')) return problem(res, 400, 'invalid_feature_value', 'flags are booleans')
      if (b.record_version !== t.version) return problem(res, 409, 'optimistic_lock_conflict', 'stale record_version')
      t.flags = b.feature_flags
      t.version += 1
      if (t.slug === 'flaky' && !t.flakyDone) { t.flakyDone = true; return problem(res, 500, 'INTERNAL_ERROR', 'the change was applied, but the answer was lost') }
      return send(res, 200, { ...view(t), feature_flags: t.flags, record_version: t.version, updated_at: now() })
    }
    if (m[2] === 'members' && req.method === 'GET') {
      const all = memberIds.map((id, i) => ({ user_id: id, roles: i === 0 ? ['tenant_owner'] : i % 3 === 1 ? ['tenant_admin'] : i % 3 === 2 ? ['tender_admin'] : ['tender_admin', 'tenant_admin'] }))
      if (t.slug === 'sparse') {
        const step = Number(q.get('cursor') ?? 0)
        return send(res, 200, step < 3 ? { items: [], next_cursor: String(step + 1) } : { items: all.slice(1, 3) })
      }
      const members = t.ownerless_since ? all.slice(1) : all
      const p = page(members, q, (x) => x.user_id)
      return send(res, 200, { items: p.items, next_cursor: p.next_cursor })
    }
    if (m[2] === 'reassign-owner' && req.method === 'POST') {
      const b = await readBody(req)
      if (!b?.user_id) return problem(res, 400, 'validation_error', 'user_id is required')
      if (!memberIds.includes(b.user_id)) return problem(res, 422, 'invalid_owner_candidate', 'not an active member')
      t.ownerless_since = undefined
      return send(res, 200, { tenant_id: t.id, user_id: b.user_id, roles: ['tenant_owner'], ownerless_since: '' })
    }
  }

  // W-8 (R&G): the tenant is in the body. The generation id picks the answer: 0000… → 404, ffff… → 409, eeee… → 503.
  if (req.method === 'POST' && (m = path.match(/^\/v1\/operator\/generations\/([^/]+)\/rematerialise$/))) {
    const b = await readBody(req)
    const fields = []
    if (!b || typeof b.tenant_id !== 'string' || !tenants.some((x) => x.id === b.tenant_id && x.slug !== 'gone')) fields.push({ field: 'tenant_id', message: 'must be a real tenant' })
    if (typeof b?.ticket_ref !== 'string' || !b.ticket_ref.trim() || b.ticket_ref.trim().length > 128) fields.push({ field: 'ticket_ref', message: 'required, 1-128 characters' })
    if (fields.length) return problem(res, 400, 'VALIDATION_FAILED', 'invalid request', { validationErrors: fields })
    if (m[1].startsWith('0000')) return problem(res, 404, 'ARTEFACT_NOT_FOUND', 'no such generation in this tenant')
    if (m[1].startsWith('ffff')) return problem(res, 409, 'WORKFLOW_STATE_CONFLICT', 'not restartable')
    if (m[1].startsWith('eeee')) return problem(res, 503, 'WORKFLOW_ENGINE_UNAVAILABLE', 'engine down')
    return send(res, 202, { generation_id: m[1], artefact_id: randomUUID(), workflow_id: `wf-${randomUUID().slice(0, 8)}`, rematerialised_at: now() })
  }

  if (path === '/v1/operator/departments') {
    if (req.method === 'GET') return send(res, 200, { items: q.get('active_only') === 'true' ? departments.filter((d) => d.is_active) : departments })
    if (req.method === 'POST') {
      const b = await readBody(req)
      if (!b?.code || !b?.name) return problem(res, 400, 'validation_error', 'code and name are required')
      if (departments.some((d) => d.code === b.code)) return problem(res, 409, 'duplicate_code', 'a department with this code exists')
      const d = { id: `d-${departments.length + 1}`, code: b.code, name: b.name, is_system: false, is_active: true, record_version: 1 }
      departments.push(d)
      return send(res, 201, d)
    }
  }
  if ((m = path.match(/^\/v1\/operator\/departments\/([^/]+)$/))) {
    const d = departments.find((x) => x.id === m[1])
    if (req.method === 'DELETE') return problem(res, 405, 'METHOD_NOT_ALLOWED', 'retire a department instead')
    if (!d) return problem(res, 404, 'NOT_FOUND', 'unknown department')
    if (req.method === 'PATCH') {
      const b = await readBody(req)
      if (!b || typeof b.record_version !== 'number') return problem(res, 400, 'validation_error', 'record_version is required')
      if (b.code !== undefined || b.is_system !== undefined) return problem(res, 422, 'FIELD_IMMUTABLE', 'code and is_system are immutable')
      if (b.record_version !== d.record_version) return problem(res, 409, 'OPTIMISTIC_LOCK_CONFLICT', 'stale record_version', { record_version: d.record_version })
      if (d.is_system && b.name !== undefined) return problem(res, 422, 'SYSTEM_NAME_IMMUTABLE', 'system departments keep their name')
      if (d.is_system && b.is_active === false) return problem(res, 422, 'SYSTEM_DEPARTMENT_CANNOT_BE_RETIRED', 'system departments cannot be retired')
      if (b.name !== undefined) d.name = b.name
      if (b.is_active !== undefined) d.is_active = b.is_active
      d.record_version += 1
      return send(res, 200, d)
    }
  }

  if (req.method === 'GET' && path === '/v1/operator/plans') return send(res, 200, { items: plans })
  if ((m = path.match(/^\/v1\/operator\/plans\/([^/]+)(?:\/trial-profiles\/([^/]+))?$/))) {
    const plan = plans.find((p) => p.code === m[1])
    if (!plan) return problem(res, 404, 'NOT_FOUND', 'unknown plan')
    if (req.method === 'GET' && !m[2]) return send(res, 200, plan)
    if (req.method === 'PATCH') {
      const b = await readBody(req)
      if (!b || typeof b.record_version !== 'number') return problem(res, 400, 'validation_error', 'record_version is required')
      const target = m[2] ? plan.trial_profiles[m[2]] : plan
      if (m[2] && !['trial_specific', 'reduced_plan'].includes(m[2])) return problem(res, 404, 'NOT_FOUND', 'that profile is not editable')
      if (!target) return problem(res, 404, 'NOT_FOUND', 'unknown profile')
      if (b.record_version !== target.record_version) return problem(res, 409, 'OPTIMISTIC_LOCK_CONFLICT', 'stale record_version', { record_version: target.record_version })
      const fields = { ...b }
      delete fields.record_version
      if (Object.keys(fields).length === 0) return problem(res, 400, 'no_mutable_field', 'nothing to change')
      Object.assign(target, fields)
      target.record_version += 1
      return send(res, 200, m[2] ? target : plan)
    }
  }
  return problem(res, 404, 'ROUTE_NOT_FOUND', 'no such route')
}

createServer((req, res) => {
  res.setHeader('access-control-allow-origin', '*')
  res.setHeader('access-control-allow-headers', '*')
  res.setHeader('access-control-allow-methods', 'GET,POST,PATCH,DELETE,OPTIONS')
  handle(req, res).catch((e) => problem(res, 500, 'INTERNAL_ERROR', String(e)))
}).listen(PORT, () => console.log(`mock operator API on http://localhost:${PORT}`))
