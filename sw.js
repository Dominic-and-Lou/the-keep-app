/**
 * The Keep service worker
 * Caches the shell for offline access, always fetches chat live
 */

const CACHE_NAME = 'the-keep-v38';
const SCOPE_URL = new URL(self.registration.scope);
const scopedUrl = (path) => new URL(path, SCOPE_URL).href;
const INDEX_URL = scopedUrl('./');
const SHELL = [
  INDEX_URL,
  scopedUrl('index.html'),
  scopedUrl('keep.css'),
  scopedUrl('keep-shell.js'),
  scopedUrl('keep-chat.js?build=33'),
  scopedUrl('cloudbrain.js'),
  scopedUrl('continuity-archive.js?build=1'),
  scopedUrl('meatbrain.js'),
  scopedUrl('almanac.js?build=1'),
  scopedUrl('keep-mark.svg'),
  scopedUrl('manifest.json'),
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith('the-keep-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;

  const url = new URL(e.request.url);

  // The Keep shares its Supabase origin with authenticated APIs. The worker
  // owns only the public app doorway and never touches private data calls.
  if (url.origin !== SCOPE_URL.origin || !url.pathname.startsWith(SCOPE_URL.pathname)) return;

  e.respondWith(
    fetch(e.request).catch(async () => {
      const cached = await caches.match(e.request);
      if (cached) return cached;
      if (e.request.mode === 'navigate') return caches.match(INDEX_URL);
      return Response.error();
    })
  );
});
