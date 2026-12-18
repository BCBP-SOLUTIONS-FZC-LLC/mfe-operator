// Seeds the local IAM stack (docker-compose.yml) so the console has data behind the Envoy gateway.
//   docker compose up -d          # the full stack first
//   npm run seed-iam              # idempotent: tenants that exist are left alone
// Tenants and members go through org-membership's internal API (the way signup creates them). Two things have no
// API and are set in the dev Postgres: a tenant's status (it is created as `trial`) and its created_at.
// Ownerless tenants are made the real way: their owner is removed, and the service sets ownerless_since itself.
// plans and departments come from catalog's own seed data; they are not touched here.
import { execFileSync } from 'node:child_process'

const BASE = process.env.ORG_MEMBERSHIP_URL ?? `http://localhost:${process.env.ORG_MEMBERSHIP_PORT ?? 8083}`
const HEADERS = { 'content-type': 'application/json', 'x-user-id': 'iam-system', 'x-tenant-id': '00000000-0000-0000-0000-000000000000', 'x-tenant-roles': 'iam-system' }
const id = (kind, n) => `${kind}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const tenantId = (n) => id('1', n)
const userId = (n) => id('2', n)

// [slug, name, plan, status, ownerless]
const NAMED = [
  ['acme', 'Acme Ltd', 'pro', 'active', false], ['globex', 'Globex', 'starter', 'trial', false], ['initech', 'Initech', 'enterprise', 'active', true],
  ['umbrella', 'Umbrella Corp', 'pro', 'past_due', true], ['stark-industries', 'Stark Industries', 'enterprise', 'active', false],
  ['wayne-enterprises', 'Wayne Enterprises', 'enterprise', 'active', true], ['wonka', 'Wonka Industries', 'pro', 'trial', true],
  ['hooli', 'Hooli', 'enterprise', 'suspended', false], ['pied-piper', 'Pied Piper', 'starter', 'trial', false], ['soylent', 'Soylent Corp', 'pro', 'past_due', true],
  ['cyberdyne', 'Cyberdyne Systems', 'enterprise', 'active', false], ['tyrell', 'Tyrell Corp', 'pro', 'active', true], ['vandelay', 'Vandelay Imports', 'starter', 'suspended', false],
  ['oscorp', 'Oscorp', 'pro', 'trial', false],
]
const TENANTS = [...NAMED, ...Array.from({ length: 40 }, (_, i) => [`bulk-${i + 1}`, `Bulk Tenant ${i + 1}`, 'starter', 'active', false])]
const MEMBERS = 6 // besides the owner

async function call(method, path, body) {
  const r = await fetch(`${BASE}/api/v1${path}`, { method, headers: HEADERS, body: body ? JSON.stringify(body) : undefined })
  return { status: r.status, body: await r.text() }
}
const sql = (q) => execFileSync('docker', ['compose', 'exec', '-T', 'postgres', 'psql', '-U', 'iam', '-d', 'orgmembership', '-v', 'ON_ERROR_STOP=1', '-c', q], { encoding: 'utf8' })

let created = 0
for (const [i, [slug, name, plan, status, ownerless]] of TENANTS.entries()) {
  const tid = tenantId(i + 1)
  const owner = userId((i + 1) * 100)
  const r = await call('POST', '/internal/tenants', { tenant_id: tid, slug, name, plan, owner_user_id: owner, default_locale: 'en-US' })
  if (r.status === 201) {
    created++
    for (let m = 1; m <= MEMBERS; m++) {
      const u = userId((i + 1) * 100 + m)
      const mr = await call('POST', `/internal/tenants/${tid}/members`, { user_id: u, keycloak_user_id: u, email: `${slug}.user${m}@example.com` })
      if (mr.status !== 201 && mr.status !== 200) throw new Error(`member ${m} of ${slug}: ${mr.status} ${mr.body}`)
    }
    if (ownerless) {
      const dr = await call('DELETE', `/internal/tenants/${tid}/members/${owner}`)
      if (dr.status !== 200) throw new Error(`remove owner of ${slug}: ${dr.status} ${dr.body}`)
    }
  } else if (r.status !== 200 && r.status !== 409) {
    throw new Error(`create ${slug}: ${r.status} ${r.body}`)
  }
  // status and created_at: no API, dev database only. The table's checks decide which columns go with a status.
  const created_at = `2026-0${(i % 9) + 1}-15T09:00:00Z`
  const extra = { trial: "trial_ends_at = now() + interval '9 days'", suspended: "suspension_source = 'operator'" }[status] ?? `subscription_started_at = '${created_at}'`
  sql(`update tenants set status = '${status}', created_at = '${created_at}', ${extra} where id = '${tid}'`)
}
console.log(`seeded ${created} new tenants (${TENANTS.length - created} already there; status and dates are re-applied to all)`)
