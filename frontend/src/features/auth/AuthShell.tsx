import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { Heart } from 'lucide-react'
import { ThemeToggle } from '@/components/ThemeToggle'

export type AuthHeadlineBlock = { text: string; neon?: boolean }

export type AuthShellProps = {
  /** Frase completa del titular para lectores de pantalla: los bloques visuales van aria-hidden. */
  title: string
  blocks: AuthHeadlineBlock[]
  deck: ReactNode
  children: ReactNode
}

/**
 * Marco compartido por /login y /register: marca, apariencia, titular en bloques y la
 * columna del formulario separada por la misma línea vertical fina que usa la portada.
 */
export function AuthShell({ title, blocks, deck, children }: AuthShellProps) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-5 sm:px-8">
      <header className="flex flex-wrap items-center justify-between gap-3 py-5">
        <Link
          to="/"
          aria-label="Krono, ir a la portada"
          className="flex items-center gap-3 rounded-sm"
        >
          <span className="font-display text-base font-bold uppercase tracking-[0.34em]">
            Krono
          </span>
          <span aria-hidden className="detail-dot" />
        </Link>
        <ThemeToggle />
      </header>

      <hr className="rule" />

      <main className="flex flex-1 flex-col lg:justify-center">
        <div className="grid gap-9 pt-9 pb-6 sm:pt-14 lg:grid-cols-12 lg:items-center lg:gap-12 lg:py-12">
          <div className="lg:col-span-6">
            <h1 className="display-title rise" aria-label={title}>
              {blocks.map((block) => (
                <span
                  key={block.text}
                  aria-hidden
                  className={block.neon ? 'neon-word block w-fit' : 'block'}
                >
                  {block.text}
                </span>
              ))}
            </h1>
            <div
              className="rise mt-6 max-w-[52ch] text-base leading-relaxed text-frost-dim"
              style={{ animationDelay: '90ms' }}
            >
              {deck}
            </div>
          </div>

          <div className="lg:col-span-6 lg:border-l lg:border-emerald/20 lg:pl-10 xl:pl-12">
            <div className="rise" style={{ animationDelay: '170ms' }}>
              {children}
            </div>
          </div>
        </div>
      </main>

      <footer className="mt-14 pb-8">
        <hr className="rule" />
        <p className="mt-5 flex items-center justify-center gap-1.5 text-sm text-frost-dim">
          Made with
          <Heart
            aria-label="love"
            role="img"
            className="icon text-danger"
            size={14}
            fill="currentColor"
          />
          by KoreV1
        </p>
      </footer>
    </div>
  )
}
