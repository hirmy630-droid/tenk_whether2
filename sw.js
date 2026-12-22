'use strict';
const VERSION = '20261223-v2-02';
const BASE = self.registration.scope;
const PREFIX = 'weather-pwa-' + encodeURIComponent(BASE) + '-';
const CACHE_NAME = PREFIX + VERSION;
const INDEX = new URL('index.html', BASE).href;
const MANIFEST = new URL('manifest.json', BASE).href;
function isAppDocument(url) {
  return url.origin === new URL(BASE).origin &&
    (url.pathname === new URL(BASE).pathname || url.pathname === new URL(INDEX).pathname);
}
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const response = await fetch(INDEX, { cache: 'no-store' });
    if (!response.ok) throw new Error('index.html download failed');
    const cache = await caches.open(CACHE_NAME);
    await cache.put(INDEX, response);
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE_NAME).map(key => caches.delete(key)));
    const clients = await self.clients.matchAll({ type: 'window' });
    await self.clients.claim();
    await Promise.all(clients.filter(client => isAppDocument(new URL(client.url))).map(async client => {
      client.postMessage({ type: 'WEATHER_APP_UPDATED', version: VERSION });
    }));
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (request.mode === 'navigate' && isAppDocument(url)) {
    // キャッシュ優先：まずキャッシュを返してすぐ開き、裏で最新版を取り直して
    // 次回起動に備える（アプリ更新の反映は次に開いたとき。天気データは常に最新取得）
    const network = (async () => {
      const response = await fetch(INDEX, { cache: 'no-store' });
      if (response.ok) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(INDEX, response.clone());
      }
      return response;
    })();
    event.waitUntil(network.catch(() => {}));
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(INDEX);
      if (cached) return cached;
      try {
        return await network;
      } catch (_) {
        return new Response('通信できません。接続を確認して再度開いてください。', {
          status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      }
    })());
  } else if (url.href === MANIFEST) {
    event.respondWith(fetch(request, { cache: 'no-store' }));
  }
  // Weather APIs and other pages bypass this cache.
});
