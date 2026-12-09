import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from '../../src/app/App'
import type { OperatorServices } from '../../src/presentation/features/services'
import { startOperatorPlatform } from './platform'
import { stubServices, withServices } from './services'

/** Renders the whole console at `path` (with an optional `?search`) as a platform operator, on stub services. */
export async function renderConsole(path: string, o: { services?: ReturnType<typeof stubServices>; platform?: Parameters<typeof startOperatorPlatform>[0]; state?: unknown; before?: () => void } = {}) {
  const platform = startOperatorPlatform(o.platform)
  await new Promise((resolve) => setTimeout(resolve, 0)) // the message catalogue loads asynchronously
  o.before?.()
  const services: OperatorServices = o.services ?? stubServices()
  const Wrapper = withServices(services, platform.Wrapper)
  const [pathname = '/', search = ''] = path.split('?')
  const view = render(
    <Wrapper>
      <MemoryRouter initialEntries={[{ pathname, search: search ? `?${search}` : '', state: o.state }]}>
        <App />
      </MemoryRouter>
    </Wrapper>,
  )
  return { ...view, services, platform }
}
