// The dependency policy as tests (LLD §1, §15.1; VERSIONING.md): the three platform packages are pinned
// exactly and move together, never ahead of web-shell's; tools whose output the pipeline compares are pinned
// exactly; no range floats to "latest"; the lockfile and node_modules agree with package.json.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from '@rstest/core'

const ROOT = join(__dirname, '../..')
const read = <T>(file: string): T => JSON.parse(readFileSync(join(ROOT, file), 'utf8')) as T
interface Manifest {
  engines?: { node?: string }
  dependencies: Record<string, string>
  devDependencies: Record<string, string>
  peerDependencies: Record<string, string>
  overrides?: Record<string, unknown>
}
const pkg = read<Manifest>('package.json')
const lock = read<{ packages: Record<string, { version?: string; dev?: boolean; dependencies?: Record<string, string>; devDependencies?: Record<string, string> }> }>('package-lock.json')
const all: Record<string, string> = { ...pkg.dependencies, ...pkg.devDependencies }
const installed = (name: string): string | undefined => {
  const file = join(ROOT, 'node_modules', name, 'package.json')
  return existsSync(file) ? read<{ version: string }>(`node_modules/${name}/package.json`).version : undefined
}

const PLATFORM = ['frontend-sdk', 'webpack-preset', 'eslint-plugin'].map((n) => `@bcbp-solutions-fzc-llc/${n}`)
const EXACT = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/

describe('platform packages (frontend-sdk, webpack-preset, eslint-plugin)', () => {
  it('are pinned to one exact version, the same for all three', () => {
    const versions = PLATFORM.map((n) => all[n])
    for (const v of versions) expect(v).toMatch(EXACT)
    expect(new Set(versions).size).toBe(1)
  })

  it('declare the SDK as a peer at that version or a caret range of it', () => {
    const [version] = PLATFORM.map((n) => all[n]!)
    expect(pkg.peerDependencies['@bcbp-solutions-fzc-llc/frontend-sdk']).toBe(`^${version}`)
  })

  it('are installed and locked at the pinned version', () => {
    const [version] = PLATFORM.map((n) => all[n]!)
    for (const name of PLATFORM) {
      expect(installed(name), `${name} in node_modules`).toBe(version)
      expect(lock.packages[`node_modules/${name}`]?.version, `${name} in the lockfile`).toBe(version)
    }
  })

  it('the version in VERSIONING.md and the LLD header is the pinned one', () => {
    const [version] = PLATFORM.map((n) => all[n]!)
    expect(readFileSync(join(ROOT, 'VERSIONING.md'), 'utf8')).toContain(`\`${version}\``)
    expect(readFileSync(join(ROOT, 'docs/lld/mfe-operator-lld.md'), 'utf8')).toContain(`**\`${version}\`**`)
  })
})

describe('pins and ranges', () => {
  it('pins the tools whose output the pipeline compares, exactly', () => {
    for (const name of ['@playwright/test', 'dependency-cruiser', '@opentelemetry/api', '@fontsource-variable/geist', '@fontsource-variable/inter']) {
      expect(all[name], name).toMatch(EXACT)
    }
  })

  it('uses no floating range (latest, *, a URL or a git ref)', () => {
    for (const [name, range] of Object.entries({ ...all, ...pkg.peerDependencies })) {
      expect(range, name).not.toMatch(/^(\*|latest|next|x|)$|^(git|http|file|github:)/)
    }
  })

  it('the TypeScript aliases point at npm packages with a version range', () => {
    expect(all['typescript']).toMatch(/^npm:@typescript\/typescript6@\^6\./)
    expect(all['@typescript/native']).toMatch(/^npm:typescript@~7\./)
  })

  it('React, React DOM and their types share a major', () => {
    const major = (range: string | undefined) => range?.replace(/^[\^~]/, '').split('.')[0]
    expect(all['react']).toBe(all['react-dom'])
    expect(major(all['@types/react'])).toBe(major(all['react']))
    expect(major(all['@types/react-dom'])).toBe(major(all['react-dom']))
  })

  it('requires Node 22 or later, as .nvmrc and the image do', () => {
    expect(pkg.engines?.node).toBe('>=22')
    expect(Number(readFileSync(join(ROOT, '.nvmrc'), 'utf8').trim().replace(/^v/, '').split('.')[0])).toBeGreaterThanOrEqual(22)
  })

  it('keeps the overrides that pin happy-dom to the direct dependency', () => {
    expect(pkg.overrides?.['happy-dom']).toBe('$happy-dom')
  })
})

describe('lockfile and node_modules agree with package.json', () => {
  const root = lock.packages['']!
  it.each(Object.entries(all))('%s is declared in the lockfile root with the same range and installed', (name, range) => {
    const declared = { ...root.dependencies, ...root.devDependencies }
    expect(declared[name], `${name} in the lockfile root`).toBe(range)
    expect(installed(name) ?? installed(name.replace(/^npm:/, '')), `${name} installed`).toBeDefined()
  })

  it('every installed direct dependency satisfies its major (or exact) pin', () => {
    for (const [name, range] of Object.entries(all)) {
      if (range.startsWith('npm:')) continue // an alias: checked by its own test above
      const have = installed(name)!
      const want = range.replace(/^[\^~]/, '')
      if (EXACT.test(range)) expect(have, name).toBe(range)
      else expect(have.split('.')[0], name).toBe(want.split('.')[0])
    }
  })

  it('has no production dependency marked dev-only, and none of the dev tools in dependencies', () => {
    for (const name of Object.keys(pkg.dependencies)) expect(lock.packages[`node_modules/${name}`]?.dev, name).not.toBe(true)
    for (const name of ['@playwright/test', 'eslint', 'typescript', '@rstest/core', 'tailwindcss', 'daisyui']) expect(pkg.dependencies[name], name).toBeUndefined()
  })
})
