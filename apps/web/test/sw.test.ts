import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

/*
 * The service worker's Web Push handlers (ADR 0019), run against a stand-in `self`: what a push shows, and where
 * tapping the notification goes. public/sw.js is plain JS that the build copies, so it is loaded as text here.
 */
const SRC = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../public/sw.js'), 'utf8');
const ORIGIN = 'https://tangwong.example';

type Handler = (e: object) => void;
function file(type: string, body = 'content') {
  const res = new Response(body, { headers: { 'content-type': type } });
  return Object.defineProperty(res, 'type', { value: 'basic' });
}

function worker(tabs: string[] = [], opening?: Promise<void>) {
  const saved = new Map<string, Response>();
  const key = (req: Request | string) => (typeof req === 'string' ? req : new URL(req.url).pathname);
  const cache = {
    open: vi.fn(async () => ({
      match: async (req: Request | string) => saved.get(key(req)),
      delete: async (req: Request | string) => saved.delete(key(req)),
      put: async (req: Request | string, res: Response) =>
        saved.set(key(req), Object.defineProperty(res, 'type', { value: 'basic' })),
    })),
  };
  const network = vi.fn(async (req: Request | string, _opts?: RequestInit) => {
    const path = key(req);
    if (path === '/') return file('text/html', '<script src="/assets/app.js"></script><link href="/assets/app.css">');
    if (path.endsWith('.css')) return file('text/css; charset=utf-8');
    return file(path.includes('missing') ? 'text/html' : 'text/javascript');
  });
  const on: Record<string, Handler> = {};
  const shown: { title: string; options: NotificationOptions }[] = [];
  const closedTags: string[] = [];
  const focused: string[] = [];
  const opened: string[] = [];
  const posted: object[] = [];
  const self = {
    location: new URL(ORIGIN),
    skipWaiting: vi.fn(),
    addEventListener: (type: string, h: Handler) => {
      on[type] = h;
    },
    registration: {
      showNotification: async (title: string, options: NotificationOptions) => {
        await opening;
        shown.push({ title, options });
      },
      getNotifications: async () =>
        shown.map(({ options: { tag, data } }) => ({ tag, data, close: () => closedTags.push(tag!) })),
    },
    clients: {
      matchAll: async () =>
        tabs.map((url) => ({
          url,
          visibilityState: url.endsWith('#seen') ? 'visible' : 'hidden',
          postMessage: (data: object) => posted.push(data),
          focus: async () => focused.push(url),
        })),
      get: async (id: string) => {
        const url = tabs[Number(id)];
        return url && { focus: async () => focused.push(url) };
      },
      openWindow: async (url: string) => opened.push(url),
    },
  };
  const shell = ['/', '/assets/app.js', '/assets/app.css'];
  new Function('self', 'caches', 'fetch', SRC.replace("['__SHELL__']", JSON.stringify(shell)))(self, cache, network);
  const fire = async (type: string, init: object) => {
    const waits: Promise<unknown>[] = [];
    on[type]!({ ...init, waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
  };
  return {
    saved,
    requests: () => network.mock.calls.length,
    network,
    cache,
    install: () => fire('install', {}),
    skipWaiting: self.skipWaiting,
    async get(path: string, mode = 'cors') {
      const pending: Promise<unknown>[] = [];
      on.fetch!({
        request: { url: ORIGIN + path, method: 'GET', mode },
        respondWith: (res: Promise<Response>) => pending.push(res),
        waitUntil: (p: Promise<unknown>) => pending.push(p),
      });
      for (const promise of pending) await promise;
    },
    shown,
    focused,
    opened,
    posted,
    closedTags,
    message: (client: string, data: object) => fire('message', { source: { id: client }, data }),
    tap: (data: unknown) => fire('notificationclick', { notification: { data, close: vi.fn() } }),
    push: (raw: string | null) => fire('push', { data: raw === null ? null : { json: () => JSON.parse(raw) } }),
    click: (url: string) => {
      let closed = false;
      return fire('notificationclick', { notification: { data: { url }, close: () => (closed = true) } }).then(
        () => closed,
      );
    },
  };
}

describe('local media reminders', () => {
  const show = { type: 'tw:media', id: 1, body: 'ไมค์ยังเปิดอยู่' };

  it('only focuses the originating tab, including when another tab has the same house open', async () => {
    const path = `${ORIGIN}/h/abcdefghij`;
    const w = worker([path, `${path}?view=day`]);
    await w.message('1', show);
    const notice = w.shown[0]!;
    expect(notice.options.data).toEqual({ mediaClient: '1' });
    expect(notice.options.body).toBe(show.body);
    expect(JSON.stringify(notice)).not.toContain(path);
    await w.tap(notice.options.data);
    await w.tap({ mediaClient: 'closed' });
    expect(w.focused).toEqual([`${path}?view=day`]);
    expect(w.opened).toEqual([]);
  });

  it('waits for pending display and closes just the requested reminder for that client', async () => {
    let finish!: () => void;
    const w = worker(
      [],
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    await w.message('0', { type: 'another' });
    const pending = [
      w.message('0', show),
      w.message('1', show),
      w.message('0', { ...show, id: 2 }),
      w.message('0', { ...show, body: '' }),
    ];
    await Promise.resolve();
    finish();
    await Promise.all(pending);
    expect(w.shown).toHaveLength(3);
    expect(w.closedTags).toEqual([w.shown[0]!.options.tag]);
  });
});

it('only navigates unresponsive legacy app windows on the first upgrade, never first installs or API pages', async () => {
  vi.useFakeTimers();
  try {
    const navigate = vi.fn().mockResolvedValue(null);
    const acknowledge = vi.fn((_ping: string, [port]: MessagePort[]) => port?.postMessage(true));
    const old = { url: `${ORIGIN}/h/abcdefghij?view=day#room`, frameType: 'top-level', postMessage: vi.fn(), navigate };
    const clients = {
      claim: vi.fn(),
      matchAll: async () => [
        old,
        { ...old, url: `${ORIGIN}/`, postMessage: acknowledge },
        { ...old, url: `${ORIGIN}/api/me` },
        { ...old, url: 'https://other.example/' },
        { ...old, frameType: 'nested' },
      ],
    };
    const keys = ['unrelated', 'tangwong-__BUILD_VERSION__'];
    const cache = { keys: async () => keys, delete: vi.fn() };
    let activate!: Handler;
    const self = {
      location: new URL(ORIGIN),
      clients,
      addEventListener: (type: string, handler: Handler) => {
        if (type === 'activate') activate = handler;
      },
    };
    class Channel {
      port1 = { onmessage: null as null | (() => void), close: vi.fn() };
      port2 = { postMessage: () => this.port1.onmessage?.() };
    }
    new Function('self', 'caches', 'MessageChannel', SRC)(self, cache, Channel);
    const run = async () => {
      let done!: Promise<void>;
      activate({
        waitUntil: (task: Promise<void>) => {
          done = task;
        },
      });
      await vi.advanceTimersByTimeAsync(3100);
      await done;
    };
    await run();
    expect(cache.delete).not.toHaveBeenCalled();
    keys.push('tangwong-1797580871201');
    await run();
    expect(navigate).not.toHaveBeenCalled();
    keys.push('tangwong-2026-12-18-old');
    await run();
    expect(clients.claim).toHaveBeenCalledTimes(3);
    expect(acknowledge).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledExactlyOnceWith(old.url);
  } finally {
    vi.useRealTimers();
  }
});

describe('service worker: assets', () => {
  it('bypasses the browser cache and activates only a complete matching shell', async () => {
    const w = worker();
    await w.install();
    expect(w.skipWaiting).toHaveBeenCalledOnce();
    expect([...w.saved.keys()]).toEqual(['/', '/assets/app.js', '/assets/app.css']);
    for (const [, opts] of w.network.mock.calls) expect(opts?.cache).toBe('reload');
    expect(w.cache.open).toHaveBeenCalledWith('tangwong-__BUILD_VERSION__');
  });

  it('rejects a mismatched page or 200 HTML entry before writing any offline files', async () => {
    const w = worker();
    w.network.mockResolvedValueOnce(file('text/html', '<script src="/assets/old.js"></script>'));
    await expect(w.install()).rejects.toThrow('different releases');
    const serve = w.network.getMockImplementation()!;
    w.network.mockImplementationOnce(serve).mockResolvedValueOnce(file('text/html; charset=utf-8'));
    await expect(w.install()).rejects.toThrow('/assets/app.js');
    expect(w.saved.size).toBe(0);
    expect(w.skipWaiting).not.toHaveBeenCalled();
  });

  it('evicts an invalid hit and bypasses immutable browser cache entries', async () => {
    const w = worker();
    w.saved.set('/assets/app.js', file('text/html'));
    await w.get('/assets/app.js');
    expect(w.network.mock.calls[0]?.[1]?.cache).toBe('reload');
    expect(w.saved.get('/assets/app.js')?.headers.get('content-type')).toBe('text/javascript');
    w.network.mockResolvedValueOnce(file('text/html'));
    await w.get('/assets/app.css');
    expect(w.network.mock.calls[2]?.[1]?.cache).toBe('reload');
    expect(w.saved.get('/assets/app.css')?.headers.get('content-type')).toMatch(/^text\/css/);
  });

  it('still serves online assets if Cache Storage is inaccessible', async () => {
    const w = worker();
    w.cache.open.mockRejectedValueOnce(Error('No storage'));
    await w.get('/assets/app.js');
    expect(w.requests()).toBe(1);
    expect(w.saved.size).toBe(0);
  });

  it('fetches a lazy chunk once and ignores API calls, unversioned sprites and query variants', async () => {
    const w = worker();
    for (const path of ['/api/me', '/build.json', '/chars/a.png', '/assets/game.js?q=1']) await w.get(path);
    expect(w.requests()).toBe(0);
    await w.get('/assets/game.js');
    await w.get('/assets/game.js');
    expect(w.requests()).toBe(1);
    expect([...w.saved.keys()]).toEqual(['/assets/game.js']);
  });

  it('keeps HTML fallbacks and invite navigations out of the asset cache', async () => {
    const w = worker();
    await w.get('/assets/missing.js');
    expect(w.requests()).toBe(2);
    await w.get('/h/abcdefghij?invite=x', 'navigate');
    expect(w.requests()).toBe(3);
    expect(w.saved.size).toBe(0);
  });
});

describe('service worker: Web Push', () => {
  it('shows the house name, the line and the tag, and keeps the house link', async () => {
    const w = worker();
    await w.push(
      JSON.stringify({
        v: 1,
        title: 'บ้านริมคลอง',
        body: 'ต้น ส่งข้อความส่วนตัว: มาไหม',
        tag: 'h1:d:u1',
        url: '/h/abcdefghij',
      }),
    );
    expect(w.shown).toEqual([
      {
        title: 'บ้านริมคลอง',
        options: {
          body: 'ต้น ส่งข้อความส่วนตัว: มาไหม',
          tag: 'h1:d:u1',
          renotify: true,
          icon: '/icons/icon-192.png',
          lang: 'th',
          data: { url: '/h/abcdefghij' },
        },
      },
    ]);
  });

  it('still shows something for an empty or broken push (a browser requires it)', async () => {
    const w = worker();
    await w.push(null);
    await w.push('not json');
    for (const n of w.shown) {
      expect(n.title).toBe('ตั้งวง');
      expect(n.options.body).toBe('มีความเคลื่อนไหวในบ้าน');
      expect(n.options.tag).toBeUndefined();
      // renotify without a tag is a TypeError in the browser
      expect((n.options as { renotify?: boolean }).renotify).toBe(false);
      expect(n.options.data).toEqual({ url: '/' });
    }
    expect(w.shown).toHaveLength(2);
  });

  it('never links outside the site', async () => {
    const w = worker();
    for (const url of ['//evil.example/h', '/\\evil.example', 'https://evil.example/h/x', 'javascript:alert(1)', 42])
      await w.push(JSON.stringify({ title: 't', body: 'b', url }));
    expect(w.shown.map((n) => (n.options.data as { url: string }).url)).toEqual(['/', '/', '/', '/', '/']);
  });

  it('keeps old and malformed notification destinations on this origin at click time', async () => {
    const w = worker();
    for (const url of [
      'https://other.example/',
      'not a URL://',
      '//other.example',
      `${ORIGIN}//other.example`,
      'https://[',
    ]) {
      await w.click(url);
    }
    expect(w.opened.every((url) => new URL(url).origin === ORIGIN)).toBe(true);
    expect(w.opened).toHaveLength(5);
    await w.click('/h/abcdefghij?m=x');
    expect(w.opened.at(-1)).toBe(`${ORIGIN}/h/abcdefghij?m=x`);
  });

  it('routes reminders to the occurrence in an open member tab and leaves guest calls alone', async () => {
    const house = '/h/abcdefghij';
    const guest = `${ORIGIN}${house}?visit=guest`;
    const member = ORIGIN + house;
    const w = worker([guest, member]);
    await w.click(`${house}?event=12`);
    expect(w.focused).toEqual([member]);
    expect(w.posted).toEqual([{ type: 'tw:event', house: 'abcdefghij', id: 12 }]);
    const standalone = worker([guest]);
    await standalone.click(`${house}?event=12`);
    expect(standalone.opened).toEqual([`${member}?event=12`]);
    expect(standalone.posted).toEqual([]);
  });

  it('brings a reminder of the calendar to the open tab, at the appointment or at today', async () => {
    const house = '/h/abcdefghij';
    const w = worker([ORIGIN + house]);
    await w.click(`${house}?cal=12`);
    // the list of the morning is about no single one
    await w.click(`${house}?cal=today`);
    expect(w.posted).toEqual([
      { type: 'tw:cal', house: 'abcdefghij', id: 12 },
      { type: 'tw:cal', house: 'abcdefghij', id: 0 },
    ]);
    for (const query of ['', '?cal=', '?cal=0', '?cal=x', '?cal=-1', '?cal=1.5', '?event=today'])
      await w.click(house + query);
    expect(w.posted).toHaveLength(2);
    expect(w.focused).toHaveLength(9);
    const closed = worker();
    await closed.click(`${house}?cal=today`);
    expect(closed.opened).toEqual([`${ORIGIN}${house}?cal=today`]);
  });

  it('a tap brings forward the tab that has the house open, or opens it', async () => {
    const w = worker([`${ORIGIN}/`, `${ORIGIN}/h/abcdefghij?m=x`]);
    expect(await w.click('/h/abcdefghij')).toBe(true);
    expect(w.focused).toEqual([`${ORIGIN}/h/abcdefghij?m=x`]);
    expect(w.opened).toEqual([]);
    await w.click('/h/zzzzzzzzzz');
    expect(w.opened).toEqual([`${ORIGIN}/h/zzzzzzzzzz`]);
  });
});

it('keeps private pushes visible without disclosing a house or preview on the lock screen', async () => {
  const w = worker();
  await w.push(JSON.stringify({ private: true, title: 'secret', body: 'sensitive', url: '/h/abcdefghij' }));
  expect(w.shown).toHaveLength(1);
  expect(w.shown[0]).toMatchObject({
    title: 'ตั้งวง',
    options: { body: 'มีการแจ้งเตือนใหม่', data: { url: '/h/abcdefghij' } },
  });
});

describe('service worker: a call pushed while the house is connected', () => {
  const push = JSON.stringify({
    v: 1,
    title: 'ตุ่น · โทรหาคุณ',
    body: 'x',
    tag: 'abc:c:u1',
    url: '/h/abcdefghij',
    live: true,
    wait: true,
  });

  it('shows nothing when a window of that house is on screen', async () => {
    const w = worker([`${ORIGIN}/h/abcdefghij#seen`]);
    await w.push(push);
    expect(w.shown).toEqual([]);
  });

  it('shows it when the tab is behind, keeps it on a desktop, and does not ring a ringing call again', async () => {
    const w = worker([`${ORIGIN}/h/abcdefghij`]);
    await w.push(push);
    expect(w.shown[0]!.options).toMatchObject({ requireInteraction: true, data: { wait: true } });
    expect(w.shown[0]!.options).toMatchObject({ renotify: true });
    await w.push(push);
    expect(w.shown[1]!.options).toMatchObject({ renotify: false });
  });

  it('rings over a notification that has stopped waiting', async () => {
    const w = worker([`${ORIGIN}/h/abcdefghij`]);
    await w.push(JSON.stringify({ ...JSON.parse(push), wait: undefined }));
    await w.push(push);
    expect(w.shown[1]!.options).toMatchObject({ renotify: true });
  });
});

describe('service worker: a call answered on another device', () => {
  const done = JSON.stringify({
    v: 1,
    title: 't',
    body: 'b',
    tag: 'abc:c:u1',
    url: '/h/abcdefghij',
    live: true,
    done: true,
  });

  it('takes the ringing notification away where the house is on screen', async () => {
    const w = worker([`${ORIGIN}/h/abcdefghij#seen`]);
    await w.push(JSON.stringify({ v: 1, title: 'x', body: 'y', tag: 'abc:c:u1', url: '/h/abcdefghij', wait: true }));
    await w.push(done);
    expect(w.shown).toHaveLength(1);
    expect(w.closedTags).toEqual(['abc:c:u1']);
  });

  it('quietly replaces it elsewhere', async () => {
    const w = worker([]);
    await w.push(done);
    expect(w.shown[0]!.options).toMatchObject({ silent: true, tag: 'abc:c:u1' });
    expect(w.shown[0]!.options).not.toHaveProperty('requireInteraction');
  });
});
