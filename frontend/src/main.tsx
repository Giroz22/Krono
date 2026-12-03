import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'
import { queryClient } from '@/app/query'
import { router } from '@/app/router'
import '@/styles.css'

const container = document.getElementById('root')
if (!container) {
  throw new Error('Falta el contenedor #root en index.html')
}

// El navegador no repone el scroll solo: la memoria por URL de `ScrollMemory` lo hace, y las dos
// cosas a la vez se pelean. `manual` es una línea que también evita el rebote al recargar.
if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual'

createRoot(container).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
)
