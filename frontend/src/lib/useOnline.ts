import { useEffect, useState } from 'react'

/**
 * ¿Hay conexión, según el navegador?
 *
 * Es una pista, no una verdad: `navigator.onLine` dice que hay una interfaz de red, no que el
 * servidor conteste (el wifi de la pileta puede estar asociado y no salir a internet). Por eso la
 * pantalla no decide nada con esto: lo usa para no intentar lo que ya se sabe que va a fallar y para
 * avisar. La verdad la da el primer pedido que falla.
 */
export function useOnline(): boolean {
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  )

  useEffect(() => {
    const up = () => setOnline(true)
    const down = () => setOnline(false)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    setOnline(navigator.onLine)
    return () => {
      window.removeEventListener('online', up)
      window.removeEventListener('offline', down)
    }
  }, [])

  return online
}
