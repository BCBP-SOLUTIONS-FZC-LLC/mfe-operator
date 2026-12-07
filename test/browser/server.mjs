// Serves the production build (dist/) the way the image does, for the browser suite: the image's CSP
// (nginx/document-headers.conf is the one source) plus Trusted Types, the SPA fallback, and the dev runtime
// config. Records every /api, /otel and /csp-report request at GET /__test/state: the standalone page has no
// identity, so it must make none.
import { createServer } from 'node:http'
import { existsSync, readFileSync } from 'node:fs'
import { extname, join, normalize, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '../..')
const DIST = join(ROOT, 'dist')
const PORT = Number(process.env.PORT ?? 5013)
const CSP = /add_header Content-Security-Policy "([^"]+)"/.exec(readFileSync(join(ROOT, 'nginx/document-headers.conf'), 'utf8'))?.[1]
if (!CSP) throw new Error('no Content-Security-Policy in nginx/document-headers.conf')
const POLICY = `${CSP}; require-trusted-types-for 'script'; report-uri /csp-report`
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff' }

const state = { requests: [], cspReports: [] }

createServer((req, res) => {
  const url = new URL(req.url, 'http://x')
  const path = decodeURIComponent(url.pathname)
  if (path === '/__test/state') return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(state))
  if (path === '/__test/reset') { state.requests = []; state.cspReports = []; return void res.writeHead(204).end() }
  if (path === '/csp-report') {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => { state.cspReports.push(body); res.writeHead(204).end() })
    return
  }
  if (/^\/(api|otel)(\/|$)/.test(path)) { state.requests.push(`${req.method} ${path}`); return void res.writeHead(404).end() }
  const headers = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'cache-control': 'no-cache' }
  if (path === '/config/runtime.json') return void res.writeHead(200, { ...headers, 'content-type': 'application/json' }).end(readFileSync(join(ROOT, 'config/runtime.local.json')))
  const file = normalize(join(DIST, path))
  if (file.startsWith(DIST) && existsSync(file) && extname(file)) {
    return void res.writeHead(200, { ...headers, 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file))
  }
  if (extname(path)) return void res.writeHead(404, headers).end() // a missing asset is a 404, never index.html
  // ?nocsp serves the page without its CSP, for the axe cases only (axe is an injected script).
  res.writeHead(200, { ...headers, 'content-type': 'text/html', ...(url.searchParams.has('nocsp') ? {} : { 'content-security-policy': POLICY }) }).end(readFileSync(join(DIST, 'index.html')))
}).listen(PORT, '127.0.0.1', () => console.log(`browser-suite server on http://127.0.0.1:${PORT}`))
