// BizdenBize service worker: the site also opens when the connection is bad.
//   Pages, scripts, styles   newest version from the network; the stored copy only without a connection.
//   Pictures, fonts          stored copy at once; the new version is fetched behind it for the next time.
// Addresses are stored without ?…, so listing.html?id=1 and ?id=2 are one copy and the phone does not fill up.
const CACHE = 'bizdenbize-v4'; // a new name throws all old copies away
const OFFLINE = '/offline.html';
const FIRST = [OFFLINE, '/manifest.json', '/logo.png', '/icons/icon-96.png', '/icons/icon-192.png', '/brand.css', '/bb-ortak.js',
  '/lang.js', '/lang-de.js', '/site-footer.js', '/site-kesfet.js', '/pwa-install.js'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE)
    .then((cache) => Promise.all(FIRST.map((address) => cache.add(address).catch(() => null))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  const address = url.origin + url.pathname;
  const isPage = request.mode === 'navigate';

  const fromNetwork = () => fetch(request).then((answer) => {
    if (answer.status === 200 && !answer.redirected) {
      const copy = answer.clone();
      event.waitUntil(caches.open(CACHE).then((cache) => cache.put(address, copy)).catch(() => null)); // phone full: go on without a copy
    }
    return answer;
  });
  const fromStore = () => caches.match(address);

  if (isPage || /\.(html|js|css|json)$/.test(url.pathname)) {
    event.respondWith(fromNetwork().catch(async () => (await fromStore()) || (isPage && (await caches.match(OFFLINE))) || Response.error()));
  } else {
    event.respondWith((async () => {
      const stored = await fromStore();
      const fresh = fromNetwork();
      if (!stored) return fresh;
      event.waitUntil(fresh.catch(() => null));
      return stored;
    })());
  }
});
