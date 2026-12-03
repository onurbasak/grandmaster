'use strict';
const HASHES = {"bilardo-3d-grandmaster.html":"8dcff7b1576e9b33875ffc0c01513e495e29011f6c29c45e565411f5183b2b01","curling-3d-grandmaster.html":"7670794bb8bf6c02ba70b132f4e35bcc4b83a34c7d38adcdc027ad28d4f69121","go-3d-grandmaster.html":"53bf4acfa80ff4cafd108d2f6e41ec6298b101b2c75ee9ea0c2e074986b1c35d","index.html":"7d425ee24dd7fca1c0c2fb632dc4679b41c2241286aa893a5da5f97c9661e422","quoridor-3d-grandmaster.html":"ae1a1758040d3c02f492bf350ebf3371ef3e496a8cfd3465d3f19921b1567ea5","satranc-3d-grandmaster.html":"96af15e8aaf3aadd465f63233ff8a8181bb5d4216bc151d1b9c1ec74af4b16bf","tavla-3d-grandmaster.html":"5a0291e3ed59da7007fe474d2289e4f4a41636648bdb094344c7d5d9e1c62e63","manifest.webmanifest":"5398718b0aa88464361466384b6057fc3a77118d7d19ce2b5c6d0f2f7ed00f81"};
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
