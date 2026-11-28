import type { ReactNode } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { SiteHeader } from '@/components/SiteHeader'

/**
 * Marco de toda la aplicación: la misma marca, la misma línea divisoria y el mismo pie en la
 * portada y en los paneles. Una pantalla nueva no rearma el encabezado: lo hereda de acá.
 *
 * El encabezado es uno solo (`SiteHeader`) y no sabe en qué ruta está: la sección activa se marca
 * en el contenido de cada pantalla, donde no compite con la navegación de cuenta.
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-5 sm:px-8">
      <SiteHeader />

      <hr className="rule" />

      <main className="flex-1 pb-4">{children}</main>

      <footer className="mt-16 pb-8">
        <hr className="rule" />
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-frost-dim">Krono — gestión de torneos de hockey subacuático</p>
          <a
            href="https://github.com/Giroz22/Krono"
            className="link-quiet inline-flex items-center gap-1.5 text-sm"
          >
            Código fuente
            <ArrowUpRight aria-hidden className="icon" size={14} />
          </a>
        </div>
      </footer>
    </div>
  )
}
