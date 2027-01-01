/* UMANTAI service worker mínimo.
 * Permite instalar la web como app y deja pasar las peticiones a la red
 * (incluido el POST del menú "Compartir" de Android hacia /compartir/subir).
 */
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', () => {
  // Sin respondWith: el navegador sigue el pedido normal por la red.
});
