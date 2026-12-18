// The vendored Swagger files are what the contract tests trust: they must be exactly what PIN.json says.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from '@rstest/core'

const DIR = join(__dirname, 'swagger')
const pin = JSON.parse(readFileSync(join(DIR, 'PIN.json'), 'utf8')) as { pinnedOn: string; files: Record<string, string>; external: Record<string, { source: string; commit: string; pinnedOn: string }> }

describe('pinned Swagger (IAM, and R&G for W-8)', () => {
  it('has exactly the services this remote calls', () => {
    expect(Object.keys(pin.files).sort()).toEqual(['iam-catalog-admin.yaml', 'iam-org-membership.yaml', 'llm-retrieval-generation.yaml'])
    expect(readdirSync(DIR).filter((f) => f.endsWith('.yaml')).sort()).toEqual(Object.keys(pin.files).sort())
  })
  it.each(Object.entries(pin.files))('%s matches its pinned SHA-256', (file, sha) => {
    expect(createHash('sha256').update(readFileSync(join(DIR, file))).digest('hex')).toBe(sha)
  })
  it('records when it was pinned', () => {
    expect(pin.pinnedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
  it('records the R&G commit and date its file was read at', () => {
    expect(pin.external['llm-retrieval-generation.yaml']).toMatchObject({ commit: expect.stringMatching(/^[0-9a-f]{40}$/), pinnedOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) })
  })
})

describe('known gaps in the pinned Swagger (a failure means IAM fixed one: update the adapter notes and this test)', () => {
  const org = readFileSync(join(DIR, 'iam-org-membership.yaml'), 'utf8')
  const catalog = readFileSync(join(DIR, 'iam-catalog-admin.yaml'), 'utf8')
  const section = (text: string, path: string) => text.slice(text.indexOf(`  ${path}:`), text.indexOf('\n  /', text.indexOf(`  ${path}:`) + 1))
  it('O-4 declares no 409, though IAM says it answers one', () => {
    expect(section(org, '/operator/tenants/{id}/feature-flags')).not.toContain('"409"')
  })
  it('lists no operator route for tenants, tenant flags read, members or departments read', () => {
    expect(org).not.toMatch(/\/operator\/tenants:/)
    expect(org).not.toMatch(/\/operator\/tenants\/\{id\}\/members:/)
    expect(section(catalog, '/operator/departments')).not.toContain('    get:')
  })
})
