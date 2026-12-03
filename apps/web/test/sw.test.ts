import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/*
 * The service worker's Web Push handlers (ADR 0019), run against a stand-in `self`: what a push shows, and where
 * tapping the notification goes. public/sw.js is plain JS that the build copies, so it is loaded as text here.
 */
const SRC = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../public/sw.js'), 'utf8');
const ORIGIN = 'https://tangwong.example';

type Handler = (e: object) => void;
function worker(tabs: string[] = []) {
  const on: Record<string, Handler> = {};
  const shown: { title: string; options: NotificationOptions }[] = [];
  const focused: string[] = [];
  const opened: string[] = [];
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, h: Handler) => {
      on[type] = h;
    },
    registration: {
      showNotification: async (title: string, options: NotificationOptions) => {
        shown.push({ title, options });
      },
    },
    clients: {
      matchAll: async () => tabs.map((url) => ({ url, focus: async () => focused.push(url) })),
      openWindow: async (url: string) => opened.push(url),
    },
  };
  new Function('self', 'caches', 'fetch', SRC)(self, {}, () => undefined);
  const fire = async (type: string, init: object) => {
    const waits: Promise<unknown>[] = [];
    on[type]!({ ...init, waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
  };
  return {
    shown,
    focused,
    opened,
    push: (raw: string | null) => fire('push', { data: raw === null ? null : { json: () => JSON.parse(raw) } }),
    click: (url: string) => {
      let closed = false;
      return fire('notificationclick', { notification: { data: { url }, close: () => (closed = true) } }).then(
        () => closed,
      );
    },
  };
}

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

  it('a tap brings forward the tab that has the house open, or opens it', async () => {
    const w = worker([`${ORIGIN}/`, `${ORIGIN}/h/abcdefghij?m=x`]);
    expect(await w.click('/h/abcdefghij')).toBe(true);
    expect(w.focused).toEqual([`${ORIGIN}/h/abcdefghij?m=x`]);
    expect(w.opened).toEqual([]);
    await w.click('/h/zzzzzzzzzz');
    expect(w.opened).toEqual([`${ORIGIN}/h/zzzzzzzzzz`]);
  });
});
