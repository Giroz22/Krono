import { QueryClient } from '@tanstack/react-query'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
    mutations: {
      /**
       * Las mutaciones no se pausan solas. Por defecto React Query las retiene cuando el navegador
       * dice que no hay red y las reanuda al volver: la acción queda en el limbo, sin error visible,
       * y se pierde al cerrar la pestaña. Acá cada pantalla decide qué hacer cuando falla —la mesa
       * del partido guarda la jugada en el navegador (`offlineQueue`)—, y para eso el pedido tiene
       * que llegar a ejecutarse.
       */
      networkMode: 'always',
    },
  },
})
