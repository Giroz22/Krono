import { Link } from '@tanstack/react-router'

/**
 * 404 de la aplicación. En `/admin` es también la respuesta para quien no es administrador:
 * no se confirma que la ruta exista (docs/SCOPE-V1.md §9).
 */
export function NotFoundPage() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col justify-center px-5 py-16">
      <p className="label">Error 404</p>
      <h1 className="display-title mt-4">
        Página no <span className="neon-word">encontrada</span>
      </h1>
      <p className="mt-5 max-w-[46ch] text-base leading-relaxed text-frost-dim">
        La dirección que buscás no existe o cambió de lugar.
      </p>
      <div className="mt-8">
        <Link to="/" className="control-quiet w-fit">
          Volver a la portada
        </Link>
      </div>
    </div>
  )
}
