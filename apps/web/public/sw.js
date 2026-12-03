// ตั้งวง service worker: installable app shell + offline page. Never caches /api/* (live game data).
const VERSION = '__BUILD_VERSION__';
const CACHE = `tangwong-${VERSION}`;
const SHELL = ['__SHELL__'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('tangwong-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (req.mode === 'navigate') {
    // Network first so a new deploy shows up immediately; fall back to the cached shell, then the offline page.
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put('/', copy));
          }
          return res;
        })
        .catch(() => caches.match('/').then((hit) => hit || caches.match('/offline.html'))),
    );
    return;
  }
  event.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok && res.type === 'basic' && url.pathname.startsWith('/assets/')) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});

// Web Push (ADR 0019): while you are away a house sends a small encrypted message (house name, who, a short preview).
// One notification per conversation, event or test: the same tag replaces the earlier one instead of piling up.
self.addEventListener('push', (event) => {
  let msg = {};
  try {
    msg = (event.data && event.data.json()) || {};
  } catch {
    msg = {};
  }
  const text = (v, fallback) => (typeof v === 'string' && v ? v.slice(0, 300) : fallback);
  // only a page of this site ('//x' and '/\\x' would leave it)
  let url = '/';
  try {
    const u = new URL(typeof msg.url === 'string' ? msg.url : '/', self.location.origin);
    if (u.origin === self.location.origin) url = u.pathname + u.search;
  } catch {
    url = '/';
  }
  event.waitUntil(
    self.registration.showNotification(text(msg.title, 'ตั้งวง'), {
      body: text(msg.body, 'มีความเคลื่อนไหวในบ้าน'),
      tag: text(msg.tag, undefined),
      icon: '/icons/icon-192.png',
      lang: 'th',
      data: { url },
    }),
  );
});

// Tapping it brings the house forward when it is open in a tab, otherwise opens it. Other tabs (maybe in a call) stay put.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin);
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      const open = wins.find((w) => {
        const u = new URL(w.url);
        return u.origin === url.origin && u.pathname === url.pathname;
      });
      return open ? open.focus() : self.clients.openWindow(url.href);
    }),
  );
});
