// Rules the architecture constitution and the LLD turn into tests (LLD §4.2, §12, §14): what the code may not
// contain, every API template under the operator prefix, and a catalogue with no hard-coded words.
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from '@rstest/core'
import en from '../../../src/infrastructure/configuration/locales/en.json'

const SRC = join(__dirname, '../../../src')
const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : /\.(ts|tsx)$/.test(e.name) && !e.name.endsWith('.d.ts') ? [join(dir, e.name)] : []))
const files = walk(SRC).map((file) => ({ file: relative(SRC, file), text: readFileSync(file, 'utf8') }))

/** Source with comments removed, so a rule is not tripped by a sentence that names what is forbidden. */
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')

describe('forbidden in this console (LLD §4.2, §12, §14)', () => {
  const forbidden: [string, RegExp][] = [
    ['a tenant session hook', /\b(useSessionContext|useReadOnly|useFeatureFlag|useRefreshSessionContext|useSwitchWorkspace)\b/],
    ['SDK navigation', /frontend-sdk\/nav/],
    ['an identity header', /x-user-id|x-tenant-id|x-tenant-roles/i],
    ['raw browser storage', /\b(localStorage|sessionStorage)\b/],
    ['console output', /\bconsole\.(log|warn|error|info|debug)\b/],
    ['dangerouslySetInnerHTML', /dangerouslySetInnerHTML/],
    ['innerHTML', /\.innerHTML\b/],
    ['eval', /\beval\s*\(|new Function\s*\(/],
    ['a token or credential read', /getAccessToken|access_token|Authorization/],
    ['a tenant, self-service or public API', /['"`]\/v1\/(me|public|tenants)\b/],
  ]
  it.each(forbidden)('contains no %s', (_name, pattern) => {
    const hits = files.filter((f) => pattern.test(code(f.text))).map((f) => f.file)
    // The tenant page's Commercial link is the one move to another remote (LLD §4.2 rule 3).
    expect(_name === 'SDK navigation' ? hits.filter((h) => h !== 'presentation/pages/TenantPage.tsx') : hits).toEqual([])
  })
  it('reaches SDK navigation from the tenant page only', () => {
    expect(files.filter((f) => /frontend-sdk\/nav/.test(code(f.text))).map((f) => f.file)).toEqual(['presentation/pages/TenantPage.tsx'])
  })

  it('uses no runtime CSS-in-JS and no inline script', () => {
    const hits = files.filter((f) => /styled-components|@emotion|<script\b/.test(code(f.text))).map((f) => f.file)
    expect(hits).toEqual([])
  })
})

describe('API templates', () => {
  const calls = files
    .filter((f) => f.file.startsWith('infrastructure/api/') && f.file.endsWith('.http.ts'))
    .flatMap((f) => [...f.text.matchAll(/client\s*\.\s*(get|post|put|patch|delete)\s*(?:<[^>(]*>)?\(\s*'([^']+)'/g)].map((m) => ({ file: f.file, method: m[1]!, template: m[2]! })))

  it('finds the adapters’ calls', () => {
    expect(calls.length).toBeGreaterThanOrEqual(11)
  })
  it('all start with /v1/operator/', () => {
    expect(calls.filter((c) => !c.template.startsWith('/v1/operator/'))).toEqual([])
  })
  it('never delete a department (always 405)', () => {
    expect(calls.filter((c) => c.method === 'delete')).toEqual([])
  })
})

describe('message catalogue', () => {
  const literals = new Set(files.flatMap((f) => [...code(f.text).matchAll(/['"`]([a-z][A-Za-z0-9]*(?:\.[A-Za-z0-9_]+)+)(?:['"`]|\$\{)/g)].map((m) => m[1]!)))
  const prefixes = ['flags.key.', 'flags.choice.', 'status.', 'plan.', 'role.', 'plans.option.', 'plans.profile.']
  const dynamic = (key: string) => prefixes.some((p) => key.startsWith(p) && files.some((f) => f.text.includes(`'${p.slice(0, -1)}'`) || f.text.includes(`\`${p}\${`)))

  it('has no unused key', () => {
    const unused = Object.keys(en).filter((k) => !literals.has(k) && !dynamic(k))
    expect(unused).toEqual([])
  })

  it('has every key the code asks for', () => {
    const asked = files.flatMap((f) => [...f.text.matchAll(/\bt\(\s*'([^']+)'/g)].map((m) => ({ file: f.file, key: m[1]! })))
    expect(asked.filter((a) => !(a.key in en))).toEqual([])
  })

  it('has every key the problem reader can return', () => {
    const text = files.find((f) => f.file === 'infrastructure/api/problem.ts')!.text
    const keys = [...text.matchAll(/'(errors\.[A-Za-z]+)'/g)].map((m) => m[1]!)
    expect(keys.length).toBeGreaterThan(10)
    expect(keys.filter((k) => !(k in en))).toEqual([])
  })
})

describe('no hard-coded words in components (syntax tree)', () => {
  const textAttributes = new Set(['aria-label', 'title', 'placeholder', 'alt', 'aria-description'])
  const found: string[] = []
  for (const f of files.filter((x) => x.file.endsWith('.tsx'))) {
    const sf = ts.createSourceFile(f.file, f.text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
    const visit = (node: ts.Node) => {
      if (ts.isJsxText(node) && /\p{L}/u.test(node.text)) found.push(`${f.file}: text "${node.text.trim()}"`)
      if (ts.isJsxAttribute(node) && textAttributes.has(node.name.getText()) && node.initializer && ts.isStringLiteral(node.initializer)) found.push(`${f.file}: ${node.name.getText()}="${node.initializer.text}"`)
      ts.forEachChild(node, visit)
    }
    visit(sf)
  }
  it('has none in JSX text or text attributes', () => {
    expect(found).toEqual([])
  })
})
