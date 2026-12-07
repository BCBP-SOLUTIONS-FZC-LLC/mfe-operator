// The development mock of the operator API (scripts/mock-operator-api.mjs) as a real HTTP server on a free
// port, for the e2e journeys: the real adapters, the SDK client and the screens talk to it over fetch.
import { spawn, type ChildProcess } from 'node:child_process'
import { createServer } from 'node:net'
import { resolve } from 'node:path'
import { rs } from '@rstest/core'

export type MockApi = { origin: string; requests: string[]; stop(): void }

const freePort = () =>
  new Promise<number>((ok, fail) => {
    const s = createServer()
    s.once('error', fail)
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number }
      s.close(() => ok(port))
    })
  })

/** Starts the mock and routes every `/v1/operator/*` request the page makes to it, recording `METHOD path?query`. */
export async function startMockApi(): Promise<MockApi> {
  const port = await freePort()
  const child: ChildProcess = spawn(process.execPath, [resolve(__dirname, '../../scripts/mock-operator-api.mjs')], { env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise<void>((ok, fail) => {
    child.once('error', fail)
    child.stdout!.on('data', (d: Buffer) => String(d).includes('mock operator API') && ok())
  })
  const origin = `http://127.0.0.1:${port}`
  const requests: string[] = []
  const real = globalThis.fetch
  rs.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : undefined
    const url = new URL(req?.url ?? String(input), 'http://localhost')
    requests.push(`${(init?.method ?? req?.method ?? 'GET').toUpperCase()} ${url.pathname}${url.search}`)
    return real(`${origin}${url.pathname}${url.search}`, init ?? (req ? { method: req.method, headers: req.headers, body: req.body, signal: req.signal } : undefined))
  })
  return { origin, requests, stop: () => { rs.unstubAllGlobals(); child.kill() } }
}
