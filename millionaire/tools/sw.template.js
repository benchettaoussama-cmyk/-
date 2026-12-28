// مولّد من tools/sw.template.js بواسطة tools/pwa.mjs — لا تعدله يدوياً.
const VERSION = '__VERSION__', CACHE = 'mln-' + VERSION;
const CORE = __CORE__;
const WARM = __WARM__; // أصوات وأعلام تُحمّل في الخلفية بعد التشغيل
const url = (p) => new URL(p, registration.scope).href;
self.addEventListener('install', (e) => e.waitUntil((async () => {
  const c = await caches.open(CACHE);
  await Promise.all(CORE.map(async (p) => { const r = await fetch(url(p), { cache: 'no-cache' }); if (!r.ok) throw new Error(p); await c.put(url(p), r); }));
  await self.skipWaiting();
})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('mln-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
let warming;
const warm = async () => {
  const c = await caches.open(CACHE);
  for (let i = 0; i < WARM.length; i += 8) await Promise.all(WARM.slice(i, i + 8).map(async (p) => { if (!(await c.match(url(p)))) { const r = await fetch(url(p)); if (r.ok) await c.put(url(p), r); else throw new Error(p); } }));
  await c.put('__warm', new Response('1'));
};
self.addEventListener('message', (e) => { if (e.data === 'warm') e.waitUntil(warming ??= warm().catch(() => {}).finally(() => (warming = null))); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/api/')) return;
  const live = /(overlay|bank\.version|config)\.json$/.test(u.pathname); // الشبكة أولاً
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(e.request, { ignoreSearch: true }) ?? (e.request.mode === 'navigate' && u.pathname.endsWith('/') ? await c.match(u.origin + u.pathname + 'index.html') : undefined);
    if (hit && !live) return hit;
    try { const r = await fetch(e.request); if (r.ok && r.status === 200 && live) await c.put(u.origin + u.pathname, r.clone()); return r; } catch (err) { if (hit) return hit; throw err; }
  })());
});
