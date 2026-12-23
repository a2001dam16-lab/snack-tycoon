// 讓遊戲離線也打得開：把頁面和字型存一份在這台裝置。
// 有網路時一律先抓最新版，抓不到（出門在外、家裡電腦關機）才用存起來的那一份。
// 存檔和出題的 API（/api/…）不經過這裡，永遠直接連伺服器。
const CACHE = 'snack-tycoon-v1';
const PAGE = self.registration.scope;

// 第一次開遊戲就先存一份頁面，之後離線也打得開
self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then(c => c.add(new Request(PAGE, { cache: 'no-cache' }))).catch(() => {}));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name);
    await self.clients.claim();
  })());
});

async function pageFirstFromNetwork(request) {
  const cache = await caches.open(CACHE);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 6000);
  try {
    const res = await fetch(request, { signal: ctl.signal, cache: 'no-cache' });
    if (res.ok) { await cache.put(PAGE, res.clone()); return res; }
    return (await cache.match(PAGE)) || res;          // 隧道沒開時 Cloudflare 會回錯誤頁：改用存起來的遊戲
  } catch (err) {
    const hit = await cache.match(PAGE);
    if (hit) return hit;
    throw err;
  } finally { clearTimeout(timer); }
}

async function fontFromCache(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok || res.type === 'opaque') cache.put(request, res.clone());
  return res;
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    if (url.pathname.includes('/api/')) return;
    if (req.mode === 'navigate' && url.href.split(/[?#]/)[0].replace(/index\.html$/, '') === PAGE) event.respondWith(pageFirstFromNetwork(req));
    return;
  }
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') event.respondWith(fontFromCache(req));
});
