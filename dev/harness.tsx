// DEV ONLY (npm run dev:harness): the console without a shell or a platform realm. It starts the SDK's test
// platform as a signed-in platform operator and mounts the real App; /api is proxied to the development mock
// (npm run mock-api, port 5019). Nothing here is part of `npm run build`: rsbuild.config.ts adds this entry
// only when OPERATOR_HARNESS=1.
//
// Query parameters: readonly=1 (read:platform only, writes disabled), stepup=1 (every write is asked to
// re-authenticate first: the draft is kept and nothing is sent).
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/geist'
import '@fontsource-variable/inter'
import App from '../src/app/App'
import { startOperatorPlatform } from '../test/fixtures/platform'

const params = new URLSearchParams(window.location.search)
const readOnly = params.get('readonly') === '1'

const platform = startOperatorPlatform({
  permissions: readOnly ? ['read:platform'] : ['read:platform', 'manage:platform'],
  user: { id: 'op-1', email: 'ada.lovelace@example.com', displayName: 'Ada Lovelace' } as never,
})

const bar = document.createElement('form')
bar.style.cssText = 'position:fixed;right:8px;bottom:8px;z-index:9999;display:flex;gap:8px;align-items:center;padding:6px 10px;font:12px system-ui;background:#111;color:#fff;border-radius:8px;opacity:.9'
bar.innerHTML = `<strong>harness</strong>
  <label><input type="checkbox" name="readonly" value="1" ${readOnly ? 'checked' : ''}/> read-only operator</label>
  <button>apply</button>`
bar.addEventListener('submit', (e) => {
  e.preventDefault()
  const next = new URLSearchParams(new FormData(bar) as never)
  window.location.search = next.toString()
})
document.body.append(bar)

const root = document.getElementById('app')
if (!root) throw new Error('Root element #app not found')
createRoot(root).render(
  <platform.Wrapper>
    <App />
  </platform.Wrapper>,
)
