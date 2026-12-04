'use strict';
const HASHES = {"bilardo-3d-grandmaster.html":"62e2e694d3f637d8a505c43c85b8ba6fcb5462c0ee5ffc92d6aef88526a76ca7","curling-3d-grandmaster.html":"a795e923462941567f5f3d87aed89424b457ba5b836cc350ede8da7dc1a5a05a","go-3d-grandmaster.html":"64284e9b0fc104d0c66f88f299538d2034db2142b1db81175064b906f5a18caf","index.html":"4274f0e2172258eced5c6af5d589874d6e37789e6b328fc1f267f3bf1f8a4b6f","quoridor-3d-grandmaster.html":"835630bc802d6818ca7ce65dbb88eea7b644ac0bca17f87bb3348a9f5b787f83","satranc-3d-grandmaster.html":"70ab7df9b357ec20fd63cf65ac6c189667243d1d600407ea61246dbfaae6263d","tavla-3d-grandmaster.html":"9112e7543b776e8541ad688503ba5b36d1c4b8dc7b1cbcdd721e1270796a3899","manifest.webmanifest":"5398718b0aa88464361466384b6057fc3a77118d7d19ce2b5c6d0f2f7ed00f81"};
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
