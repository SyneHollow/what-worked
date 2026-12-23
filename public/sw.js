// Offline support, and the door for things shared from other apps. The server fills in the two values below.
const SAVED = __SAVED__;
const CACHE = 'site-__VERSION__';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SAVED.map((url) => new Request(url, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((key) => key.startsWith('site-') && key !== CACHE).map((key) => caches.delete(key))))
    .then(() => self.clients.claim()));
});

// Shared text and files are put aside on this device. They are never passed to the server.
async function keepShared(request) {
  try {
    const form = await request.formData();
    const kept = await caches.open('shared');
    const file = form.get('file');
    const text = ['title', 'text', 'url'].map((name) => form.get(name)).filter((v) => typeof v === 'string' && v).join('\n');
    if (file instanceof File && file.size) await kept.put('/shared/file', new Response(file, { headers: { 'content-type': file.type } }));
    if (text) await kept.put('/shared/text', new Response(text));
    return Response.redirect('/start?share=yes', 303);
  } catch {
    return Response.redirect('/start?share=retry', 303);
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;
  if (request.method === 'POST' && url.pathname === '/share-in') { event.respondWith(keepShared(request)); return; }
  if (request.method !== 'GET') return;
  // With no connection every page opens My cases, which works offline.
  // Fresh from the site when there is a connection, from this device when there is not. Private pages are never saved.
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('/case', { ignoreVary: true })));
  } else if (SAVED.includes(url.pathname)) {
    event.respondWith(fetch(request).catch(() => caches.match(url.pathname, { ignoreVary: true })));
  }
});
