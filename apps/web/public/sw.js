// ตั้งวง service worker: installable app shell + offline page. Never caches /api/* (live game data).
const VERSION = '__BUILD_VERSION__';
const CACHE = `tangwong-${VERSION}`;
const SHELL = ['__SHELL__'];

// During a rollout, a missing asset can return the previous index.html with status 200.
// Check both cache hits and network responses, including the initial offline install.
function validFile(path, res) {
  if (res.status !== 200 || res.type !== 'basic' || res.redirected) return false;
  const type = res.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
  if (path === '/' || path === '/offline') return type === 'text/html';
  if (path.endsWith('.js')) return type === 'text/javascript' || type === 'application/javascript';
  if (path.endsWith('.css')) return type === 'text/css';
  if (path.endsWith('.wasm')) return type === 'application/wasm';
  return !!type && type !== 'text/html' && type !== 'application/xhtml+xml';
}

async function installShell() {
  // Reload bypasses even an immutable HTTP cache entry left by an older release.
  const files = await Promise.all(SHELL.map(async (path) => {
    const res = await fetch(path, { cache: 'reload', redirect: 'error' });
    if (!validFile(path, res)) throw Error('Unexpected shell response for ' + path);
    if (path === '/') {
      const html = await res.clone().text();
      for (const entry of SHELL) {
        if (entry.startsWith('/assets/') && /\.(js|css)$/.test(entry) && !html.includes('"' + entry + '"'))
          throw Error('The page and service worker are from different releases');
      }
    }
    return [path, res];
  }));
  // Do not replace the working offline shell until every file belongs to a usable build.
  const cache = await caches.open(CACHE);
  await Promise.all(files.map(([path, res]) => cache.put(path, res)));
  await self.skipWaiting();
}

self.addEventListener('install', (event) => event.waitUntil(installShell()));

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

async function cachedFile(event, path) {
  const req = event.request;
  const cache = await caches.open(CACHE).catch(() => null);
  const hit = await cache?.match(req).catch(() => undefined);
  if (hit && validFile(path, hit)) return hit;
  if (hit) await cache.delete(req).catch(() => undefined);
  // A miss can still hit the browser's own HTTP cache. Retry a bad response once.
  let res = await fetch(req, hit ? { cache: 'reload' } : undefined);
  if (!hit && res.status === 200 && !validFile(path, res)) res = await fetch(req, { cache: 'reload' });
  if (cache && validFile(path, res)) {
    event.waitUntil(cache.put(req, res.clone()).catch(() => undefined));
  }
  return res;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (req.mode === 'navigate') {
    // Only installation writes the known shell. Never replace it with a navigation response or an invite URL.
    event.respondWith(fetch(req).catch(async () => {
      const cache = await caches.open(CACHE);
      return (await cache.match('/')) || cache.match('/offline');
    }));
    return;
  }
  // Leave unversioned sprites to the HTTP cache and avoid opening Cache Storage for every image.
  const asset = url.pathname.startsWith('/assets/');
  if (url.search || url.pathname === '/' || (!asset && !SHELL.includes(url.pathname))) return;
  event.respondWith(cachedFile(event, url.pathname));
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
  const tag = text(msg.tag, undefined);
  const wait = msg.wait === true;
  const done = msg.done === true;
  const show = async () => {
    // A call or invitation is already on a house window that is on screen. Safari must show every push.
    if (msg.live === true && !apple() && (await onScreen(url))) {
      // answered elsewhere: this window's earlier notification goes too
      if (done && tag) for (const n of await self.registration.getNotifications({ tag })) n.close();
      return;
    }
    // A call that is already ringing is not rung again by the same call.
    const ringing = wait && !!tag && (await self.registration.getNotifications({ tag })).some((n) => n.data?.wait);
    await self.registration.showNotification(hidden ? 'ตั้งวง' : text(msg.title, 'ตั้งวง'), {
      body: hidden ? 'มีการแจ้งเตือนใหม่' : text(msg.body, 'มีความเคลื่อนไหวในบ้าน'),
      tag,
      // the next push of the same conversation replaces this one and still alerts (renotify needs a tag)
      renotify: !!tag && !ringing && !done,
      icon: '/icons/icon-192.png',
      lang: 'th',
      data: { url, ...(wait && { wait }) },
      // a push must show something: this quietly takes the ringing notification's place
      ...(done && { silent: true }),
      ...(wait && !/Android|iPhone|iPad/.test(self.navigator?.userAgent ?? '') && { requireInteraction: true }),
    });
  };
  event.waitUntil(show());
});

function apple() {
  const ua = self.navigator?.userAgent ?? '';
  return /iPhone|iPad/.test(ua) || (/Safari\//.test(ua) && !/Chrome|Chromium|Android|Edg/.test(ua));
}

/** A window of this house that is visible right now. */
async function onScreen(url) {
  const path = new URL(url, self.location.origin).pathname;
  const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  return wins.some((w) => w.visibilityState === 'visible' && new URL(w.url).pathname === path);
}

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
        return u.origin === url.origin && u.pathname === url.pathname && !u.searchParams.has('visit');
      });
      if (!open) return self.clients.openWindow(url.href);
      const house = /^\/h\/([a-z0-9]{10})\/?$/.exec(url.pathname);
      for (const kind of ['event', 'cal']) {
        const value = url.searchParams.get(kind);
        // 0 is the calendar itself, for a notice that is about no single appointment
        const id = kind === 'cal' && value === 'today' ? 0 : Number(value) || -1;
        if (house && Number.isSafeInteger(id) && id >= 0) open.postMessage({ type: `tw:${kind}`, house: house[1], id });
      }
      return open.focus();
    }),
  );
});
