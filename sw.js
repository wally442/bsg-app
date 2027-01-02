
/* BSG KORA — Service Worker
   Version V3.4 — 02/01/2027
   Règles :
   1. Supabase JS est préchargé à l'installation.
   2. Installation avec cache reload, lecture réseau no-cache.
   3. Après 4 secondes, utilisation de la réserve si disponible.
      La réponse réseau tardive est toujours conservée.
   4. waitUntil est appelé immédiatement.
   5. Les données Supabase ne sont jamais mises en cache.
*/
'use strict';

const CACHE_NAME = 'bsg-kora-v3-4-horsligne-2027-01-02';

const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

const LIBS = [
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45',
  'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800&display=swap'
];

const HOTES = new Set([
  'cdn.jsdelivr.net',
  'fonts.googleapis.com',
  'fonts.gstatic.com'
]);

const DELAI = 4000;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);

    await cache.addAll(
      APP_SHELL.map(url => new Request(url, { cache: 'reload' }))
    );

    await cache.add(
      new Request(LIBS[0], { mode: 'cors', cache: 'reload' })
    );

    await cache.add(
      new Request(LIBS[1], { mode: 'cors', cache: 'reload' })
    ).catch(() => {});

    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();

    await Promise.all(
      keys
        .filter(key => key.startsWith('bsg-kora-') && key !== CACHE_NAME)
        .map(key => caches.delete(key))
    );

    await self.clients.claim();
  })());
});

async function garder(request, response) {
  if (!response || !response.ok) return;

  const cache = await caches.open(CACHE_NAME);

  await cache.put(request, response.clone()).catch(() => {});
}

async function reserve(request) {
  const cache = await caches.open(CACHE_NAME);

  let cached = await cache.match(request, {
    ignoreSearch: true
  });

  if (!cached && request.mode === 'navigate') {
    cached = await cache.match('./index.html') ||
             await cache.match('./');
  }

  return cached || null;
}

function horsLigne() {
  return new Response(
    'BSG KORA est hors ligne. Reconnectez-vous puis réessayez.',
    {
      status: 503,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8'
      }
    }
  );
}

self.addEventListener('fetch', event => {
  const req = event.request;

  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Ressources CDN et polices.
  if (HOTES.has(url.hostname)) {
    const travail = (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(req);

      if (cached) return cached;

      const response = await fetch(req, {
        mode: 'cors'
      });

      if (response.ok) {
        await cache.put(req, response.clone()).catch(() => {});
      }

      return response;
    })();

    event.waitUntil(
      travail.then(() => undefined).catch(() => {})
    );

    event.respondWith(travail);
    return;
  }

  // Supabase et les autres domaines : aucun cache.
  if (url.origin !== self.location.origin) return;

  // Réseau sans cache navigateur.
  const reseau = fetch(req, {
    cache: 'no-cache'
  });

  // La réponse tardive est conservée.
  event.waitUntil(
    reseau
      .then(response => garder(req, response))
      .catch(() => {})
  );

  // Réponse réseau ou réserve après 4 secondes.
  const reponse = new Promise(resolve => {
    let termine = false;

    const minuterie = setTimeout(async () => {
      const copie = await reserve(req).catch(() => null);

      if (copie && !termine) {
        termine = true;
        resolve(copie);
      }
    }, DELAI);

    reseau.then(response => {
      if (!termine) {
        termine = true;
        clearTimeout(minuterie);
        resolve(response);
      }
    }).catch(async () => {
      if (!termine) {
        termine = true;
        clearTimeout(minuterie);

        const copie = await reserve(req).catch(() => null);
        resolve(copie || horsLigne());
      }
    });
  });

  event.respondWith(reponse);
});
