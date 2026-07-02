// Mäusenest – Service Worker v6
// v6: skipWaiting sofort, HTML immer vom Netz (nie stale Code auf Handy)
const CACHE_NAME = 'mausenest-v6';
const STATIC_ASSETS = [
  './manifest.json',
  './logo.png',
  'https://fonts.googleapis.com/css2?family=Chelsea+Market&family=Nunito:wght@400;600;700;800&display=swap'
];

// Install: nur statische Assets cachen, SOFORT übernehmen (kein Warten)
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(STATIC_ASSETS))
  );
  self.skipWaiting(); // Neuer SW übernimmt sofort – kein manuelles Neu laden nötig
});

// Activate: alte Caches löschen, alle Clients beanspruchen
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Message: manuelle SKIP_WAITING Nachricht (Rückwärtskompatibilität)
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

// Fetch: HTML-Dateien IMMER vom Netz – niemals stale App-Code ausliefern
// Statische Assets: Cache-first für Performance
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  const isHtml = url.pathname.endsWith('.html') || url.pathname === '/' || url.pathname.endsWith('/');
  const isFirebase = url.hostname.includes('firebase') || url.hostname.includes('google') || url.hostname.includes('gstatic');

  if (isFirebase) {
    // Firebase/Google APIs: immer Netzwerk (niemals cachen)
    return;
  }

  if (isHtml) {
    // HTML App-Dateien: Network-first, Cache nur als Fallback bei Offline
    event.respondWith(
      fetch(event.request)
        .then(res => {
          // Frische HTML-Version in Cache aktualisieren
          if (res.ok) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
          }
          return res;
        })
        .catch(() => caches.match(event.request)) // Nur offline als Fallback
    );
  } else {
    // Statische Assets (Bilder, Fonts, CSS): Cache-first für Speed
    event.respondWith(
      caches.match(event.request).then(cached => {
        if (cached) return cached;
        return fetch(event.request).then(res => {
          if (res.ok) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
          }
          return res;
        });
      })
    );
  }
});
