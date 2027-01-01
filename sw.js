'use strict';
// Bei jeder Änderung an der App die Nummer erhöhen.
// Betrifft nur Programmdateien, niemals eigene Fotos oder Aufnahmen.
const VORSILBE = 'schau-mal-';
const SPEICHER = VORSILBE + '4';
const DATEIEN = [
  './', 'index.html', 'style.css', 'inhalte.js', 'app.js', 'eltern.js', 'manifest.webmanifest',
  'media/icon-180.png', 'media/icon-512.png',
  'media/hund.jpg', 'media/katze.jpg', 'media/kuh.jpg',
  'media/hund.mp3', 'media/katze.mp3', 'media/kuh.mp3',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SPEICHER).then((c) => c.addAll(DATEIEN.map((d) => new Request(d, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((alle) => Promise.all(alle.filter((n) => n.startsWith(VORSILBE) && n !== SPEICHER).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(SPEICHER)
    .then((c) => c.match(e.request, { ignoreSearch: true }))
    .then((treffer) => treffer || fetch(e.request)));
});
