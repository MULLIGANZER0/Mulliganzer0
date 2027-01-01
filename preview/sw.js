/* Mulligan Zero · Service worker conservador.
   - La página (index.html) va SIEMPRE network-first: nadie se queda
     atrapado en una versión vieja; la caché solo responde sin conexión.
   - Iconos y manifest: cache-first con refresco en segundo plano.
   - Todo lo demás (Firebase, Scryfall, Moxfield, otros orígenes) no se toca.
   Para forzar limpieza total, sube el número de MZ_CACHE. */
'use strict';
const MZ_CACHE = 'mz-pwa-v13';
const SCOPE = self.registration.scope;
const INDEX = SCOPE + 'index.html';
const PRECACHE = [
  SCOPE,
  INDEX,
  SCOPE + 'manifest.json',
  SCOPE + 'icons/icon-192.png',
  SCOPE + 'icons/icon-512.png',
  SCOPE + 'icons/icon-maskable-512.png',
  SCOPE + 'icons/apple-touch-icon.png'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(MZ_CACHE)
      .then(c => c.addAll(PRECACHE))
      .catch(() => {})           // si algo falla, la app sigue sin SW de caché
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k !== MZ_CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return; // Firebase/APIs: directo a la red

  const esPagina = req.mode === 'navigate' ||
    url.pathname === new URL(SCOPE).pathname ||
    url.pathname.endsWith('/index.html');

  if (esPagina) {
    // Network-first con límite: si la red tarda más de 2 s, se abre la copia guardada.
    const red = fetch(req).then(r => {
      if (r && r.ok) {
        const copiaIndex = r.clone();
        const copiaScope = r.clone();
        return caches.open(MZ_CACHE)
          .then(c => Promise.all([c.put(INDEX, copiaIndex), c.put(SCOPE, copiaScope)]))
          .catch(() => {}).then(() => r);
      }
      return r;
    });
    const copia = () => caches.match(INDEX, { ignoreSearch: true })
      .then(m => m || caches.match(SCOPE, { ignoreSearch: true }));
    const limite = new Promise(ok => setTimeout(ok, 2000)).then(copia);
    e.respondWith(
      Promise.race([red, limite.then(m => m || red)])
        .catch(() => copia())
    );
    e.waitUntil(red.catch(() => {}));
    return;
  }

  // Estáticos propios (iconos, manifest): cache-first + refresco en segundo plano.
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(hit => {
      const red = fetch(req).then(r => {
        if (r && r.ok) {
          const copia = r.clone();
          caches.open(MZ_CACHE).then(c => c.put(req, copia)).catch(() => {});
        }
        return r;
      }).catch(() => hit);
      return hit || red;
    })
  );
});
