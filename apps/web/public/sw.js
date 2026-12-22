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

// Older pages have no release watcher. On the first upgrade from a date-prefixed cache, only
// navigate legacy app windows. A new page (including the one that installed us) answers the ping.
async function upgradeLegacy(client) {
  const url = new URL(client.url);
  if (
    client.frameType !== 'top-level' ||
    url.origin !== self.location.origin ||
    !/^\/(?:admin\/?|privacy\/?|h\/[a-z0-9]{10}\/?)?$/.test(url.pathname)
  ) return;
  const { port1, port2 } = new MessageChannel();
  const current = await new Promise((resolve) => {
    const timeout = setTimeout(() => resolve(false), 3000);
    port1.onmessage = () => {
      clearTimeout(timeout);
      resolve(true);
    };
    client.postMessage('tw:watching', [port2]);
  });
  port1.close();
  // Do not hold activation open for a navigation whose fetch might need this worker.
  if (!current) void client.navigate(client.url).catch(() => undefined);
}

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const old = (await caches.keys()).filter((k) => k.startsWith('tangwong-') && k !== CACHE);
    await Promise.all(old.map((k) => caches.delete(k)));
    await self.clients.claim();
    if (old.some((k) => /^tangwong-\d{4}-\d\d-\d\d-/.test(k))) {
      const clients = await self.clients.matchAll({ type: 'window' });
      await Promise.allSettled(clients.map(upgradeLegacy));
    }
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (req.mode === 'navigate') {
    // Only installation writes the known shell. Never replace it with a navigation response or an invite URL.
    event.respondWith(fetch(req).catch(() => caches.match('/').then((hit) => hit || caches.match('/offline.html'))));
    return;
  }
  // Leave unversioned sprites to the HTTP cache and avoid opening Cache Storage for every image.
  const asset = url.pathname.startsWith('/assets/');
  if (url.search || (!asset && !SHELL.includes(url.pathname))) return;
  event.respondWith(
    caches.match(req).then(async (hit) => {
      if (hit) return hit;
      const res = await fetch(req);
      // A stale chunk URL can return the SPA fallback after a deployment.
      if (asset && res.status === 200 && res.type === 'basic' && !res.headers.get('content-type')?.includes('text/html')) {
        const copy = res.clone();
        event.waitUntil(caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => undefined));
      }
      return res;
    }),
  );
});

// Check both incoming pushes and clicks on older notifications. A stored path must stay local when resolved again.
function notificationPath(value) {
  if (typeof value !== 'string') return '/';
  try {
    const u = new URL(value, self.location.origin);
    if (u.origin === self.location.origin && u.protocol === self.location.protocol && !u.pathname.startsWith('//'))
      return u.pathname + u.search;
  } catch {
    // Invalid notification data opens the home page.
  }
  return '/';
}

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
  const url = notificationPath(msg.url);
  // The house filters muted categories before sending. Every delivered push must stay visible on iOS.
  const hidden = msg.private === true;
  event.waitUntil(
    self.registration.showNotification(hidden ? 'ตั้งวง' : text(msg.title, 'ตั้งวง'), {
      body: hidden ? 'มีการแจ้งเตือนใหม่' : text(msg.body, 'มีความเคลื่อนไหวในบ้าน'),
      tag: text(msg.tag, undefined),
      icon: '/icons/icon-192.png',
      lang: 'th',
      data: { url },
    }),
  );
});

// Device-only media reminders for browsers without the window Notification constructor.
// The browser supplies the client id. The message never needs a house path or account id.
const openingMedia = new Map();
self.addEventListener('message', (event) => {
  const { type, id, body } = event.data ?? {};
  const mediaClient = event.source?.id;
  if (type !== 'tw:media' || !mediaClient || !Number.isSafeInteger(id) || typeof body !== 'string') return;
  const tag = `tw:media:${mediaClient}:${id}`;
  event.waitUntil((async () => {
    if (body) {
      const shown = self.registration.showNotification('ตั้งวง', {
        body: body.slice(0, 300), tag, lang: 'th', icon: '/icons/icon-192.png', data: { mediaClient },
      });
      openingMedia.set(tag, shown);
      try {
        await shown;
      } finally {
        openingMedia.delete(tag);
      }
    } else {
      // Turning a device off may happen while showNotification is still pending.
      await openingMedia.get(tag);
      const notices = await self.registration.getNotifications({ tag });
      for (const n of notices) if (n.tag === tag) n.close();
    }
  })().catch(() => undefined));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const mediaClient = event.notification.data?.mediaClient;
  if (mediaClient) {
    // A stale reminder must never reopen a house or switch to a different tab.
    event.waitUntil(self.clients.get(mediaClient).then((win) => win?.focus()).catch(() => undefined));
    return;
  }
  // A house push brings the matching tab forward or opens the house.
  const url = new URL(notificationPath(event.notification.data?.url), self.location.origin);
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
