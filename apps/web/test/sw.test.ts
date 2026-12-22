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
function worker(tabs: string[] = [], opening?: Promise<void>) {
  const saved = new Map<string, Response>();
  const key = (req: Request | string) => (typeof req === 'string' ? req : new URL(req.url).pathname);
  const cache = {
    match: async (req: Request | string) => saved.get(key(req)),
    open: async () => ({ put: async (req: Request | string, res: Response) => saved.set(key(req), res) }),
  };
  let requests = 0;
  const network = async (req: Request) => {
    requests++;
    const res = new Response('content', {
      headers: { 'content-type': req.url.includes('missing') ? 'text/html' : 'text/javascript' },
    });
    return Object.defineProperty(res, 'type', { value: 'basic' });
  };
  const on: Record<string, Handler> = {};
  const shown: { title: string; options: NotificationOptions }[] = [];
  const closedTags: string[] = [];
  const focused: string[] = [];
  const opened: string[] = [];
  const self = {
    location: new URL(ORIGIN),
    addEventListener: (type: string, h: Handler) => {
      on[type] = h;
    },
    registration: {
      showNotification: async (title: string, options: NotificationOptions) => {
        await opening;
        shown.push({ title, options });
      },
      getNotifications: async () => shown.map(({ options: { tag } }) => ({ tag, close: () => closedTags.push(tag!) })),
    },
    clients: {
      matchAll: async () => tabs.map((url) => ({ url, focus: async () => focused.push(url) })),
      get: async (id: string) => {
        const url = tabs[Number(id)];
        return url && { focus: async () => focused.push(url) };
      },
      openWindow: async (url: string) => opened.push(url),
    },
  };
  new Function('self', 'caches', 'fetch', SRC)(self, cache, network);
  const fire = async (type: string, init: object) => {
    const waits: Promise<unknown>[] = [];
    on[type]!({ ...init, waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
  };
  return {
    saved,
    requests: () => requests,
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
    await w.get('/h/abcdefghij?invite=x', 'navigate');
    expect(w.requests()).toBe(2);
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
