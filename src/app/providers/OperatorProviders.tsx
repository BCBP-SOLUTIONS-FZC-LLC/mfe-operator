// The mount's providers. One QueryClient per mount, cleared on unmount so a signed-out operator's data
// does not outlive the app (LLD §10). `retry: false`: the SDK's ApiClient already retries reads.
// The services are the HTTP adapters, unless an outer provider (a test) supplies its own.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'
import { OperatorServicesProvider, useProvidedServices } from '../../presentation/features/services'
import { createOperatorServices } from './composition'

export function createQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } })
}

export default function OperatorProviders({ children }: { children: ReactNode }) {
  const provided = useProvidedServices()
  const [client] = useState(createQueryClient)
  const [own] = useState(() => (provided ? undefined : createOperatorServices()))
  useEffect(() => () => client.clear(), [client])
  return (
    <QueryClientProvider client={client}>
      <OperatorServicesProvider value={provided ?? own}>{children}</OperatorServicesProvider>
    </QueryClientProvider>
  )
}
