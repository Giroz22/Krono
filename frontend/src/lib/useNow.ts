import { useEffect, useState } from 'react'

/**
 * Reloj del navegador, con pulso.
 *
 * Sirve para todo lo que cambia sin que nadie toque nada: el estado del partido se mueve cuando la
 * hora llega, no cuando el servidor avisa. Cada cuánto late lo decide quien lo usa —un segundo para
 * el reloj de juego, más tranquilo para la tabla de partidos—.
 */
export function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(timer)
  }, [intervalMs])

  return now
}
