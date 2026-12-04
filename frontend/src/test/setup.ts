import '@testing-library/jest-dom/vitest'
import { configure } from '@testing-library/react'

// El runner de CI es más lento que una máquina local: el segundo por defecto de `findBy*` y
// `waitFor` se queda corto en tests con varios pasos de tipeo y aparece como fallo intermitente.
configure({ asyncUtilTimeout: 3000 })

// jsdom no implementa el scroll: el router y las pantallas lo llaman al cambiar de ruta y ensucia
// la salida.
window.scrollTo = () => {}
Element.prototype.scrollIntoView = () => {}

// Ninguna preferencia guardada pasa de un test a otro: el tema y la barra del panel se
// recuerdan en `localStorage`, y un test no puede arrancar con la elección de otro.
beforeEach(() => {
  window.localStorage.clear()
})
