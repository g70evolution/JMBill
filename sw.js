// เก็บไฟล์หน้าแอปไว้ให้เปิดเร็ว ดึงของใหม่จากเน็ตก่อนเสมอ (ไม่แคชการเรียก Apps Script)
const CACHE = 'jmbill-v120';
const FILES = ['./', './index.html', './style.css', './config.js', './js/render.js', './js/idcard.js', './js/defaults.js', './js/api.js', './js/app.js', './js/editor.js', './js/station.js', './lib/idcard-sample.jpg', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
});
