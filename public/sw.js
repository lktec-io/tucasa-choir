/* TMC App service worker.

   What it caches
     - The app shell (index.html), refreshed on every online visit.
     - Hashed build files under /assets/ (their names change every deploy).
     - Icons, logo, manifest and the offline page.

   What it never touches
     - Any other origin: Firebase Auth, Firestore, Cloudinary audio and PDFs,
       Google Fonts. Those requests go straight to the network, uncached, so
       member attendance, admin data and authentication tokens are never
       stored by this worker.
     - Non-GET requests.
     - Email sign-in links (/attendance?...oobCode=...): fetched from the
       network and never written to the cache.

   Updating
     Pages are network-first, so an online visit always gets the newest
     index.html, which references the newest hashed bundles. A new worker
     activates immediately; bump VERSION to drop all old caches. */

const VERSION = 'tmc-v1';
const SHELL_CACHE = `${VERSION}-shell`;
const ASSET_CACHE = `${VERSION}-assets`;
const SHELL_KEY = '/__app-shell';
const OFFLINE_URL = '/offline.html';
const MAX_ASSETS = 80;

const PRECACHE = [
  OFFLINE_URL,
  '/manifest.webmanifest',
  '/favicon.png',
  '/logo-96.jpg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then(cache => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => !k.startsWith(`${VERSION}-`)).map(k => caches.delete(k)));
    if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;   // Firebase, Cloudinary, fonts: network only

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(event, url));
    return;
  }

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirst(request, ASSET_CACHE));
    return;
  }

  if (url.search === '' && (PRECACHE.includes(url.pathname) || url.pathname.startsWith('/icons/'))) {
    event.respondWith(staleWhileRevalidate(request, SHELL_CACHE));
  }
  // Anything else: default browser handling (network)
});

async function handleNavigation(event, url) {
  try {
    const response = (await event.preloadResponse) || (await fetch(event.request));
    // Store the shell only from clean URLs, never from links carrying codes
    if (response.ok && url.search === '' && isHtml(response)) {
      const cache = await caches.open(SHELL_CACHE);
      await cache.put(SHELL_KEY, response.clone());
    }
    return response;
  } catch {
    const cache = await caches.open(SHELL_CACHE);
    const shell = await cache.match(SHELL_KEY);
    if (shell && await shellIsComplete(shell.clone())) return shell;
    return (await cache.match(OFFLINE_URL)) || Response.error();
  }
}

// The cached shell is only useful offline if its main script is cached too
async function shellIsComplete(response) {
  const html = await response.text();
  const scripts = [...html.matchAll(/src="(\/assets\/[^"]+\.js)"/g)].map(m => m[1]);
  if (!scripts.length) return false;
  const assets = await caches.open(ASSET_CACHE);
  // ignoreVary: module scripts may be stored with "Vary: Origin"; hashed
  // build files never change, so the header does not matter here
  const found = await Promise.all(scripts.map(s => assets.match(s, { ignoreVary: true })));
  return found.every(Boolean);
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request, { ignoreVary: true });
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok && response.type === 'basic') {
    await cache.put(request, response.clone());
    trim(cache);
  }
  return response;
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then(response => {
      if (response.ok && response.type === 'basic') cache.put(request, response.clone());
      return response;
    })
    .catch(() => cached);
  return cached || network;
}

async function trim(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_ASSETS; i += 1) await cache.delete(keys[i]);
}

function isHtml(response) {
  return (response.headers.get('content-type') || '').includes('text/html');
}
