// Pins and checks the vendored Swagger files (test/contract/swagger): IAM's two and R&G's (W-8).
//   node scripts/contracts.mjs pin [IAM_DIR]    copy the files and rewrite PIN.json (a source that is missing is skipped and keeps its pin)
//   node scripts/contracts.mjs check [IAM_DIR]  compare the sources with the pin and print what differs
// IAM_DIR defaults to IAM_SWAGGER_DIR, else ../docs/IAM_swagger. R&G's file is read from RG_SWAGGER (a file), else
// ../../LLM/llm-retrieval-generation/docs/swagger/swagger.yaml. Neither publishes a version tag for these files, so
// the pin is the SHA-256 of each one (R&G's also records the commit it was read at). Read the diff before re-pinning.
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const VENDOR = join(ROOT, 'test/contract/swagger')
const [mode = 'check', dirArg] = process.argv.slice(2)
const iamDir = resolve(dirArg ?? process.env.IAM_SWAGGER_DIR ?? join(ROOT, '../docs/IAM_swagger'))
const rgFile = resolve(process.env.RG_SWAGGER ?? join(ROOT, '../../LLM/llm-retrieval-generation/docs/swagger/swagger.yaml'))
const SOURCES = [
  ...['iam-org-membership', 'iam-catalog-admin'].map((n) => ({ file: `${n}.yaml`, from: join(iamDir, `${n}.yaml`) })),
  { file: 'llm-retrieval-generation.yaml', from: rgFile, git: true },
]
const sha = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')
const commitOf = (file) => {
  try {
    return execFileSync('git', ['-C', dirname(file), 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  } catch {
    return undefined
  }
}
const available = SOURCES.filter((x) => existsSync(x.from))
for (const x of SOURCES) if (!existsSync(x.from)) console.warn(`Skipped ${x.file}: no file at ${x.from}`)
if (available.length === 0) {
  console.error('No Swagger source found. Pass the IAM folder as an argument, or set IAM_SWAGGER_DIR / RG_SWAGGER.')
  process.exit(2)
}

const pin = JSON.parse(readFileSync(join(VENDOR, 'PIN.json'), 'utf8'))
if (mode === 'pin') {
  const files = { ...pin.files }
  const external = { ...pin.external }
  for (const x of available) {
    copyFileSync(x.from, join(VENDOR, x.file))
    files[x.file] = sha(join(VENDOR, x.file))
    if (x.git) external[x.file] = { source: 'llm-retrieval-generation docs/swagger/swagger.yaml', commit: commitOf(x.from), pinnedOn: new Date().toISOString().slice(0, 10) }
  }
  writeFileSync(join(VENDOR, 'PIN.json'), `${JSON.stringify({ ...pin, files, external }, null, 2)}\n`)
  console.log(`Pinned ${available.length} file(s)`)
} else {
  let drift = 0
  for (const x of available) {
    if (sha(x.from) !== pin.files[x.file]) {
      drift++
      console.log(`DIFFERS  ${x.file}`)
    }
  }
  console.log(drift === 0 ? 'The Swagger files match the pin.' : `${drift} file(s) differ from the pin: read the diff, update the adapters and fixtures, then re-pin.`)
  process.exit(drift === 0 ? 0 : 1)
}
