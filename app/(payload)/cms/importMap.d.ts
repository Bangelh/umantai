import type { ImportMap } from 'payload'

// `importMap.js` lo genera `payload generate:importmap` y no está incluido en
// el `include` de tsconfig (solo .ts/.tsx). Esta declaración le da tipo al
// módulo sin tocar el JS generado.
export declare const importMap: ImportMap
