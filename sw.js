'use strict';
const HASHES = {"bilardo-3d-grandmaster.html":"3845a95bd48e07b51338d1ad604e546db580921cd364b66a4d37fdd5ae5ea628","curling-3d-grandmaster.html":"c71c287180f049d2f7565e433b8a22caccc7ede48b55dda5140317694bba209a","go-3d-grandmaster.html":"e3183e1aa81f350d748566dfda0a6742512317951054d6dd7e29eae9db96c2bb","index.html":"d1069904e02758f85b03fc9db365775048e1bc3bba5254c2fd0304a4945008c0","quoridor-3d-grandmaster.html":"3e10cfc56bf82124d42f541744b46468d8c633510a4b558e1a466f94354e543a","satranc-3d-grandmaster.html":"dc8058c957aa21e00358125ce58859637a8ec9f62ef8e4493ee46fc1d80278c1","tavla-3d-grandmaster.html":"aecf9d7741b4bf461896c1b12f09fb0a070f409b0e82db442acb2a7046f929cb","manifest.webmanifest":"5398718b0aa88464361466384b6057fc3a77118d7d19ce2b5c6d0f2f7ed00f81"};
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
