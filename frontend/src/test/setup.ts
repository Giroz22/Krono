import '@testing-library/jest-dom/vitest'

// jsdom no implementa el scroll: el router y las pantallas lo llaman al cambiar de ruta y ensucia
// la salida.
window.scrollTo = () => {}
Element.prototype.scrollIntoView = () => {}

// Ninguna preferencia guardada pasa de un test a otro: el tema y la barra del panel se
// recuerdan en `localStorage`, y un test no puede arrancar con la elección de otro.
beforeEach(() => {
  window.localStorage.clear()
})
