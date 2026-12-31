import { describe, expect, it, vi } from 'vitest';
import { ApiError, api, errorText } from '../src/lib/api';
import { fmt, randomKey, signed, storeGet, storeSet, takeParam, until } from '../src/lib/util';

describe('formatting', () => {
  it('formats chips and countdowns', () => {
    expect(fmt(1234.4)).toBe('1,234');
    expect(signed(50)).toBe('+50');
    expect(signed(-1200)).toBe('−1,200');
    expect(signed(0)).toBe('0');
    const now = Date.UTC(2026, 10, 21, 12);
    expect(until(now + 10 * 60_000, now)).toBe('อีก 10 นาที');
    expect(until(now + 5 * 3_600_000, now)).toBe('อีก 5 ชม.');
    expect(until(now + 3 * 86_400_000, now)).toBe('อีก 3 วัน');
    expect(until(now - 5 * 60_000, now)).toBe('ถึงเวลาแล้ว');
    expect(until(now - 60 * 60_000, now)).toBe('ผ่านไปแล้ว');
    expect(randomKey()).toMatch(/^[a-z0-9]{16}$/);
  });

  it('survives broken local storage', () => {
    storeSet('k', { a: 1 });
    expect(storeGet('k', null)).toEqual({ a: 1 });
    localStorage.setItem('bad', '{oops');
    expect(storeGet('bad', 7)).toBe(7);
  });
});

describe('a page that a link opens', () => {
  it('takes one word out of the address and leaves the rest', () => {
    history.replaceState(null, '', '/?account=1&m=5#top');
    expect(takeParam('account')).toBe(true);
    expect(location.pathname + location.search + location.hash).toBe('/?m=5#top');
    expect(takeParam('account')).toBe(false);
    history.replaceState(null, '', '/');
  });
});

describe('api client', () => {
  it('tells the uploader in Thai when the house file space is full', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ error: 'quota_full' }), { status: 409 })),
    );
    const err = await api.upload('abcdefghij', new File(['x'], 'a.txt')).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(errorText(err)).toBe('พื้นที่ไฟล์ของบ้านเต็ม ลบไฟล์เก่าในแผงไฟล์ก่อน');
  });

  it('maps server errors to readable Thai and sends JSON with credentials', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ error: 'bad_invite' }), { status: 403 }));
    vi.stubGlobal('fetch', fetchMock);
    const err = await api.join('abcdefghij', 'x').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(403);
    expect(errorText(err)).toContain('ลิงก์ชวน');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/houses/abcdefghij/join');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('same-origin');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(JSON.parse(String(init.body))).toEqual({ invite: 'x' });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new TypeError('offline'))),
    );
    expect(errorText(await api.me().catch((e: unknown) => e))).toBe('ต่อเน็ตไม่ได้ ลองใหม่อีกครั้ง');
    vi.unstubAllGlobals();
  });
});
