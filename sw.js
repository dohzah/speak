/* 지하철처럼 인터넷이 끊긴 곳에서도 열리게 한다. 페이지는 늘 새것을 먼저 찾고(3초), 못 받으면 저장해 둔 것을 쓴다.
   목소리(v/)와 받아쓰기 모델은 페이지가 따로 저장한다 */
const BOX = 'site1', FIRST = ['./', 'f/ko.css', 'f/en'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(BOX).then(c => c.addAll(FIRST)).catch(() => { })); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), p = u.pathname.slice(new URL(self.registration.scope).pathname.length);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (p === '' || p === 'index.html') return e.respondWith((async () => {
    const box = await caches.open(BOX), old = await box.match('./'), net = fetch(e.request).then(r => { if (r.ok) box.put('./', r.clone()); return r; });
    if (!old) return net; return Promise.race([net.catch(() => old), new Promise(r => setTimeout(() => r(old), 3000))]);
  })());
  if (/^(f|m)\//.test(p)) e.respondWith((async () => { const box = await caches.open(BOX), old = await box.match(p); if (old && !/ear\.js$/.test(p)) return old; try { const r = await fetch(e.request); if (r.ok && !/^m\/[a-z]\d$/.test(p)) box.put(p, r.clone()); return r; } catch (x) { if (old) return old; throw x; } })());
});
