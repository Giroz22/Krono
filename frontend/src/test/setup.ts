import '@testing-library/jest-dom/vitest'

// jsdom no implementa el scroll: el router lo llama al cambiar de ruta y ensucia la salida.
window.scrollTo = () => {}
