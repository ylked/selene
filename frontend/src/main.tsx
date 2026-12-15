import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router/dom'
import { ApiError } from './api'
import { router } from './App'
import { registerServiceWorker } from './pwa'
import { captureInvite } from './viewing'
import './styles.css'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2,
      refetchOnWindowFocus: true,
    },
  },
})

registerServiceWorker()
captureInvite()

// Native <input switch> exists in Safari only; elsewhere the same element gets a CSS-drawn switch.
if (!('switch' in HTMLInputElement.prototype)) document.documentElement.classList.add('no-switch')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
)
