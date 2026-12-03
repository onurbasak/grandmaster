'use strict';
const HASHES = {"bilardo-3d-grandmaster.html":"c5a0f741f84ab1e118b05114dca1948f5867ba503cc57ab409992dbfb6c482e6","curling-3d-grandmaster.html":"662520a3f35cb5afe38f391517bb1755b6be6c7625364d2c99c17e38439a68f9","go-3d-grandmaster.html":"de377e20ea18eee03f4ca6c379b6129e6c8502df8ef616ee8872a9a52e28c92e","index.html":"53f567168ad12fa21e7e094f4477b0f0ef6fcd6db61ae3ad5c83df6f4f713e6d","quoridor-3d-grandmaster.html":"b09b3c7d203e1861b4d378fbd9db01552c61a179f68f77077f0fc8840936af6f","satranc-3d-grandmaster.html":"241ee33fc436a088bcbe2e085ab076ea764759f118073b01e1272c34981c92ba","tavla-3d-grandmaster.html":"b7f77878c5ad35c3943d50574c406825b2ccb5597d06b7af508a0906a2b25465","manifest.webmanifest":"5398718b0aa88464361466384b6057fc3a77118d7d19ce2b5c6d0f2f7ed00f81"};
const prefix = 'grandmaster:' + self.registration.scope + ':';
const cacheName = prefix + Object.values(HASHES).join('');
const urlFor = file => new URL(file, self.registration.scope).href;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const assets = await Promise.all(Object.entries(HASHES).map(async ([file, hash]) => {
      const url = urlFor(file);
      const asset = new URL(url);
      asset.searchParams.set('v', hash);
      const response = await fetch(asset.href, {cache:'reload'});
      if (!response.ok) throw Error(file);
      const digest = await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer());
      const actual = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
      if (actual !== hash) throw Error('Release mismatch in ' + file);
      return [url, response];
    }));
    const cache = await caches.open(cacheName);
    await Promise.all(assets.map(([url, response]) => cache.put(url, response)));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
async function openPage(request, offlineUrl) {
  let response;
  try {
    response = await fetch(request, {cache:'no-store'});
  } catch (error) {
    const cached = await (await caches.open(cacheName)).match(offlineUrl);
    if (cached) return cached;
    throw error;
  }
  if (response.status >= 500) {
    const cached = await (await caches.open(cacheName)).match(offlineUrl);
    if (cached) return cached;
  }
  return response;
}

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.search = '';
  if (url.href === self.registration.scope) url.pathname += 'index.html';
  if (!Object.keys(HASHES).some(file => urlFor(file) === url.href)) return;
  if (event.request.mode === 'navigate' && url.pathname.endsWith('.html')) {
    event.respondWith(openPage(event.request, url.href));
    return;
  }
  event.respondWith(caches.open(cacheName).then(cache => cache.match(url.href)));
});
