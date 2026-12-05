import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { ToastProvider } from './components/common/Toast'
import './styles/index.css'

const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 5000 } } })
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={client}>
    <ToastProvider>
      <App />
    </ToastProvider>
  </QueryClientProvider>,
)
