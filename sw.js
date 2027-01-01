/* BSG KORA — règles à ne jamais retirer :
   1. La bibliothèque Supabase est mise en réserve DÈS l'installation (sinon pas de démarrage hors ligne).
   2. Les fichiers sont installés avec cache 'reload' et lus avec 'no-cache' (sinon l'ancienne version revient).
   3. Après 4 s on affiche la réserve, mais on GARDE quand même la réponse qui arrive en retard.
   4. event.waitUntil() est appelé tout de suite, jamais après la fin de l'événement.
   5. Les données Supabase ne sont jamais mises en cache. */
const CACHE_NAME = 'bsg-kora-v3-4-horsligne-2026-12-31';
const APP_SHELL = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png'];
// Outils extérieurs gardés en réserve pour démarrer sans internet
const LIBS = [
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45',
  'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800&display=swap'
];
const HOTES = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(async cache => {
    await cache.addAll(APP_SHELL.map(u => new Request(u, { cache: 'reload' }))); // toujours la version neuve
    await cache.add(LIBS[0]);               // indispensable
    await cache.add(LIBS[1]).catch(() => {}); // police : facultative
  }).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('bsg-kora-') && k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function garder(cle, response) {
  const cache = await caches.open(CACHE_NAME);
  await cache.put(cle, response).catch(() => {});
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Outils extérieurs : la réserve d'abord
  if (HOTES.includes(url.hostname)) {
    event.respondWith(caches.match(req.url).then(cached => cached || fetch(req.url, { mode: 'cors' }).then(res => {
      if (res.ok) event.waitUntil(garder(req.url, res.clone()));
      return res;
    })));
    return;
  }
  // Tout le reste d'un autre site (dont Supabase) n'est jamais gardé
  if (url.origin !== self.location.origin) return;

  // L'application : internet d'abord, la réserve si le réseau manque ou traîne
  const reseau = fetch(req, { cache: 'no-cache' });
  // Même si la réponse arrive après les 4 secondes, elle est gardée pour la prochaine fois
  event.waitUntil(reseau.then(res => res.ok ? garder(req, res.clone()) : null).catch(() => {}));
  const reserve = () => caches.match(req, { ignoreSearch: true })
    .then(c => c || (req.mode === 'navigate' ? caches.match('./index.html') : undefined));
  event.respondWith(new Promise((resolve, reject) => {
    const minuteur = setTimeout(() => reserve().then(c => c && resolve(c)), 4000);
    reseau.then(res => { clearTimeout(minuteur); resolve(res); })
      .catch(err => { clearTimeout(minuteur); reserve().then(c => c ? resolve(c) : reject(err)); });
  }));
});
