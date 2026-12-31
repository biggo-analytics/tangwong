import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, api, errorText } from '../src/lib/api';

/** fetch answered from a queue; every request is kept as method, url and parsed body. */
function fakeFetch() {
  const calls: { method: string; url: string; body: unknown; init: RequestInit }[] = [];
  const answers: (Response | Error)[] = [];
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({
      method: init.method ?? 'GET',
      url,
      body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body,
      init,
    });
    const a = answers.shift() ?? json({});
    if (a instanceof Error) throw a;
    return a;
  });
  vi.stubGlobal('fetch', fetch);
  return { calls, answer: (...a: (Response | Error)[]) => answers.push(...a) };
}
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

let f: ReturnType<typeof fakeFetch>;
beforeEach(() => {
  f = fakeFetch();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('api requests', () => {
  it('sends raw board attachments and reads their separate usage', async () => {
    const file = { id: 'tabc', name: 'a b.png', type: 'image/png', size: 1, uid: 'u', at: 1 };
    const body = new Blob(['x'], { type: file.type });
    const usage = { used: 1, quota: 2_000_000_000, warn: false };
    f.answer(json({ file }, 201), json(usage), json({ file: {} }));
    expect(await api.uploadTaskFile('h', 3, body, file.name)).toEqual(file);
    expect(f.calls[0]?.url).toBe('/api/houses/h/task-files?board=3&name=a+b.png&type=image%2Fpng');
    expect(f.calls[0]?.body).toBe(body);
    expect(await api.taskFileUsage('h')).toEqual(usage);
    expect(f.calls[1]?.url).toBe('/api/houses/h/task-files/usage');
    expect(api.taskFileUrl('h', file.id)).toBe('/api/houses/h/task-files/tabc');
    expect(api.taskFileUrl('h', file.id, true)).toBe('/api/houses/h/task-files/tabc?dl=1');
    await expect(api.uploadTaskFile('h', 3, body, file.name)).rejects.toMatchObject({ code: 'invalid_response' });
  });

  it('makes a board of a file that the page has read, and knows where a board is saved from', async () => {
    const file = { name: 'เว็บ', from: 'trello', lists: [{ name: 'ไอเดีย' }], cards: [] };
    f.answer(json({ board: 12 }, 201), json({ board: 'x' }, 201));
    expect(await api.importBoard('h', JSON.stringify(file))).toBe(12);
    // raw bytes: a JSON call may not be this long
    expect(f.calls[0]).toMatchObject({ method: 'POST', url: '/api/houses/h/task-files?import', body: file });
    expect(f.calls[0]!.init.headers).toEqual({ 'Content-Type': 'application/octet-stream' });
    await expect(api.importBoard('h', '{}')).rejects.toMatchObject({ code: 'invalid_response' });
    expect(api.boardExportUrl('h', 12, 'csv')).toBe('/api/houses/h/tasks/boards/12/export?format=csv');
  });

  it('sends GETs without a body and other methods as JSON, with the session cookie', async () => {
    f.answer(json({ me: null }), json({ me: { id: 'u1' } }), json({ house: { id: 'h' } }));
    expect(await api.me()).toBeNull();
    const look = { skin: 0, hair: 0, style: 'short', shirt: 0, pattern: 'none' } as const;
    expect(await api.saveMe('ต้น', look)).toEqual({ id: 'u1' });
    await api.renameHouse('abc', 'บ้านใหม่');
    const [get, post, patch] = f.calls;
    expect(get).toMatchObject({ method: 'GET', url: '/api/me', body: undefined });
    expect(get!.init.headers).toBeUndefined();
    for (const { init } of f.calls) {
      expect(init).toMatchObject({
        credentials: 'same-origin',
        mode: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
      });
    }
    expect(post).toMatchObject({ method: 'POST', url: '/api/me', body: { name: 'ต้น', look } });
    expect(post!.init.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(patch).toMatchObject({ method: 'PATCH', url: '/api/houses/abc', body: { name: 'บ้านใหม่' } });
  });

  it('asks what a meeting means for the task board, and passes on why it was refused', async () => {
    const info = { on: true, link: null, boards: [], plans: [] };
    f.answer(json(info), json({ error: 'not_board_admin' }, 403));
    expect(await api.meetPlan('h', { action: 'info', room: 'meet' })).toEqual(info);
    expect(f.calls[0]).toMatchObject({
      method: 'POST',
      url: '/api/houses/h/meet-plan',
      body: { action: 'info', room: 'meet' },
    });
    await expect(api.meetPlan('h', { action: 'undo', plan: 4 })).rejects.toMatchObject({
      status: 403,
      code: 'not_board_admin',
    });
  });

  it('sends an empty object for a POST without a body', async () => {
    await api.logout();
    expect(f.calls[0]).toMatchObject({ method: 'POST', url: '/api/logout', body: {} });
  });

  it('turns failures into ApiError with the server code, the HTTP status, or "network"', async () => {
    f.answer(json({ error: 'not_member' }, 403));
    const e1 = await api.house('h1').catch((e: unknown) => e);
    expect(e1).toBeInstanceOf(ApiError);
    expect(e1).toMatchObject({ status: 403, code: 'not_member' });

    f.answer(new Response('<html>oops</html>', { status: 502 }));
    expect(await api.bank('h1').catch((e: unknown) => e)).toMatchObject({ status: 502, code: 'http_502' });

    f.answer(new TypeError('Failed to fetch'));
    expect(await api.league('h1').catch((e: unknown) => e)).toMatchObject({ status: 0, code: 'network' });
  });

  it.each(['', '<html>sign in</html>', '{"ok":', 'null', '1', '[]', '{"error":"internal"}'])(
    'rejects a malformed 200 response instead of reporting a completed write (%s)',
    async (body) => {
      f.answer(new Response(body));
      await expect(api.leave('h1')).rejects.toMatchObject({ status: 200, code: 'invalid_response' });
      expect(f.calls).toHaveLength(1);
    },
  );

  it('keeps the HTTP status when an upstream returns a malformed error', async () => {
    for (const data of [null, { error: {} }, { error: 'proxy diagnostics' }]) {
      f.answer(json(data, 503));
      await expect(api.me()).rejects.toMatchObject({ status: 503, code: 'http_503' });
    }
  });

  it('only accepts an explicit null or a profile with a valid look for the session', async () => {
    const person = { uid: 'u1', name: 'ต้น', look: { skin: 0, hair: 0, style: 'short', shirt: 0, pattern: 'none' } };
    for (const data of [{}, { me: false }, { me: { ...person, uid: '' } }, { me: { ...person, look: {} } }]) {
      f.answer(json(data));
      await expect(api.me()).rejects.toMatchObject({ code: 'invalid_response' });
    }
    f.answer(json({ me: person }));
    expect(await api.me()).toEqual(person);
  });

  it('puts escaped ids in the house paths', async () => {
    await api.house('a/b?c');
    expect(f.calls[0]!.url).toBe('/api/houses/a%2Fb%3Fc');
  });
});

describe('request deadlines', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  function stall(signal: AbortSignal) {
    return new Promise<never>((_, reject) => {
      signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
    });
  }

  it('cancels session bootstrap when the view unmounts and never fetches with an already aborted signal', async () => {
    const fetch = vi.fn((_path: string, init: RequestInit) => stall(init.signal!));
    vi.stubGlobal('fetch', fetch);
    const controller = new AbortController();
    const loading = api.me(controller.signal);
    controller.abort();
    await expect(loading).rejects.toMatchObject({ status: 0, code: 'cancelled' });
    await expect(api.me(controller.signal)).rejects.toMatchObject({ status: 0, code: 'cancelled' });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]![1].signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('cancels a stalled write without replaying it', async () => {
    const fetch = vi.fn((_path: string, init: RequestInit) => stall(init.signal!));
    vi.stubGlobal('fetch', fetch);
    const result = expect(api.transfer('h', 'friend', 5, 'key')).rejects.toMatchObject({ status: 0, code: 'timeout' });
    await vi.advanceTimersByTimeAsync(20_000);
    await result;
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]![1].signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps the original deadline while reading a stalled response body', async () => {
    vi.stubGlobal('fetch', async (_path: string, init: RequestInit) => {
      await new Promise((resolve) => setTimeout(resolve, 15_000));
      return { ok: true, status: 200, json: () => stall(init.signal!) };
    });
    const result = expect(api.bank('h')).rejects.toMatchObject({ status: 0, code: 'timeout' });
    await vi.advanceTimersByTimeAsync(20_000);
    await result;
    expect(vi.getTimerCount()).toBe(0);
  });

  it('gives uploads their own longer deadline and cancels the transfer when it expires', async () => {
    const fetch = vi.fn((_path: string, init: RequestInit) => stall(init.signal!));
    vi.stubGlobal('fetch', fetch);
    const result = expect(api.upload('h', new File(['data'], 'file'))).rejects.toMatchObject({
      status: 0,
      code: 'timeout',
    });
    const signal = fetch.mock.calls[0]![1].signal!;
    await vi.advanceTimersByTimeAsync(179_999);
    expect(signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await result;
    expect(signal.aborted).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('clears all timers after completed, failed and rejected requests', async () => {
    f.answer(json({ me: null }), json({ error: 'no_session' }, 401), new TypeError('offline'));
    await api.me();
    await expect(api.me()).rejects.toMatchObject({ code: 'no_session' });
    await expect(api.me()).rejects.toMatchObject({ code: 'network' });
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('api calls', () => {
  // [call, method, url, body sent, server answer, what the call gives back]
  const cases: [() => Promise<unknown>, string, string, unknown, unknown, unknown][] = [
    [() => api.deleteAccount('u'), 'POST', '/api/me/delete', { uid: 'u' }, { ok: true }, { ok: true }],
    [() => api.eraseNextHouse('u'), 'POST', '/api/me/erase-houses', { uid: 'u' }, { ok: true, more: true }, true],
    [() => api.links(), 'GET', '/api/me/links', undefined, { links: [{ id: 'l1' }] }, [{ id: 'l1' }]],
    [() => api.unlink('l1'), 'POST', '/api/me/links/l1/delete', {}, { ok: true, left: 1 }, { ok: true, left: 1 }],
    [() => api.about(), 'GET', '/api/about', undefined, { app: 'x', contact: null }, { app: 'x', contact: null }],
    [
      () => api.createHouse('บ้าน'),
      'POST',
      '/api/houses',
      { name: 'บ้าน', starter: 'compact-c' },
      { house: { id: 'h' } },
      { id: 'h' },
    ],
    [
      () => api.createHouse('บ้าน', 'office-wing'),
      'POST',
      '/api/houses',
      { name: 'บ้าน', starter: 'office-wing' },
      { house: { id: 'h' } },
      { id: 'h' },
    ],
    [
      () => api.setHouseTheme('h', 'coast'),
      'PATCH',
      '/api/houses/h/theme',
      { theme: 'coast' },
      { ok: true },
      { ok: true },
    ],
    [() => api.join('h', 'inv'), 'POST', '/api/houses/h/join', { invite: 'inv' }, { house: { id: 'h' } }, { id: 'h' }],
    [
      () => api.invite('h'),
      'POST',
      '/api/houses/h/invite',
      { days: 7 },
      { invite: 'i', url: 'u' },
      { invite: 'i', url: 'u' },
    ],
    [() => api.invite('h', 1), 'POST', '/api/houses/h/invite', { days: 1 }, {}, {}],
    [() => api.forgetMe('h'), 'POST', '/api/houses/h/forget-me', {}, { ok: true, files: 2 }, { ok: true, files: 2 }],
    [
      () => api.setCoOwner('h', 'u2', true),
      'POST',
      '/api/houses/h/members/u2/co-owner',
      { on: true },
      { ok: true },
      { ok: true },
    ],
    [() => api.transferHouse('h', 'u2'), 'POST', '/api/houses/h/transfer', { to: 'u2' }, {}, {}],
    [() => api.deleteHouse('h', 'บ้าน'), 'POST', '/api/houses/h/delete', { name: 'บ้าน' }, {}, {}],
    [() => api.kick('h', 'u2'), 'POST', '/api/houses/h/members/u2/kick', {}, {}, {}],
    [
      () => api.setMemberRole('h', 'u2', 'r1', true),
      'POST',
      '/api/houses/h/members/u2/roles',
      { role: 'r1', on: true },
      {},
      {},
    ],
    [
      () => api.ice('h'),
      'GET',
      '/api/houses/h/ice',
      undefined,
      { iceServers: [{ urls: 'stun:x' }] },
      [{ urls: 'stun:x' }],
    ],
    [() => api.salary('h'), 'POST', '/api/houses/h/bank/salary', {}, { balance: 5 }, { balance: 5 }],
    [
      () => api.transfer('h', 'u2', 50, 'k1', 'ค่าข้าว'),
      'POST',
      '/api/houses/h/bank/transfer',
      { to: 'u2', amount: 50, key: 'k1', memo: 'ค่าข้าว' },
      { balance: 1 },
      { balance: 1 },
    ],
    [() => api.league('h'), 'GET', '/api/houses/h/league', undefined, { league: [] }, []],
    [() => api.loans('h'), 'GET', '/api/houses/h/loans', undefined, { loans: [], now: 9 }, { loans: [], now: 9 }],
    [
      () => api.offerLoan('h', 'u2', 100, 3, 'k2'),
      'POST',
      '/api/houses/h/loans',
      { to: 'u2', amount: 100, days: 3, key: 'k2' },
      { loan: { id: 'L' } },
      { id: 'L' },
    ],
    [
      () => api.loanStep('h', 'a/b', 'nudge'),
      'POST',
      '/api/houses/h/loans/a%2Fb/nudge',
      {},
      { loan: {} },
      { loan: {} },
    ],
    [
      () => api.repayLoan('h', 'L1', 20, 'k3'),
      'POST',
      '/api/houses/h/loans/L1/repay',
      { amount: 20, key: 'k3' },
      { loan: {}, balance: 3 },
      { loan: {}, balance: 3 },
    ],
    [
      () => api.providers(),
      'GET',
      '/api/auth/providers',
      undefined,
      { google: true, line: false },
      { google: true, line: false },
    ],
    [
      () => api.line('h'),
      'GET',
      '/api/houses/h/line',
      undefined,
      { enabled: true, linked: false },
      { enabled: true, linked: false },
    ],
    [
      () => api.lineLink('h'),
      'POST',
      '/api/houses/h/line/link',
      {},
      { code: 'c', expiresInMin: 5 },
      { code: 'c', expiresInMin: 5 },
    ],
    [() => api.lineUnlink('h'), 'POST', '/api/houses/h/line/unlink', {}, {}, {}],
    [() => api.pushInfo('h'), 'GET', '/api/houses/h/push', undefined, { on: true, key: 'K' }, { on: true, key: 'K' }],
    [
      () => api.pushOn('h', { endpoint: 'https://p/x', keys: { p256dh: 'p', auth: 'a' } }),
      'POST',
      '/api/houses/h/push',
      { endpoint: 'https://p/x', keys: { p256dh: 'p', auth: 'a' } },
      {},
      {},
    ],
    [() => api.pushOff('h', 'https://p/x'), 'POST', '/api/houses/h/push/delete', { endpoint: 'https://p/x' }, {}, {}],
    [() => api.pushTest('h', 'https://p/x'), 'POST', '/api/houses/h/push/test', { endpoint: 'https://p/x' }, {}, {}],
    [
      () => api.musicLookup('h', 'a&b'),
      'GET',
      '/api/houses/h/music/lookup?v=a%26b',
      undefined,
      { video: { vid: 'v' } },
      { vid: 'v' },
    ],
    [
      () => api.musicSearch('h', 'ลูกทุ่ง 2'),
      'GET',
      '/api/houses/h/music/search?q=%E0%B8%A5%E0%B8%B9%E0%B8%81%E0%B8%97%E0%B8%B8%E0%B9%88%E0%B8%87%202',
      undefined,
      { on: true, results: [] },
      { on: true, results: [] },
    ],
    [() => api.files('h'), 'GET', '/api/houses/h/files', undefined, { files: [], used: 0 }, { files: [], used: 0 }],
    [() => api.deleteFile('h', 'f1'), 'POST', '/api/houses/h/files/f1/delete', {}, {}, {}],
    [
      () => api.addTable('h', 'pokdeng', 'วงใหม่', { buyIn: 100 }),
      'POST',
      '/api/houses/h/tables',
      { game: 'pokdeng', name: 'วงใหม่', rules: { buyIn: 100 } },
      { table: { id: 'pok-2' } },
      { id: 'pok-2' },
    ],
    [
      () => api.editTable('h', 'pok-2', { name: 'x' }),
      'POST',
      '/api/houses/h/tables/pok-2',
      { name: 'x' },
      { table: { id: 'pok-2' }, pending: true },
      { table: { id: 'pok-2' }, pending: true },
    ],
    [() => api.removeTable('h', 'pok-2'), 'POST', '/api/houses/h/tables/pok-2/delete', {}, {}, {}],
    [
      () => api.rounds('h', 'pok-2'),
      'GET',
      '/api/houses/h/tables/pok-2/rounds?limit=20',
      undefined,
      { rounds: [{ n: 1 }] },
      [{ n: 1 }],
    ],
  ];

  it.each(cases.map((c) => [`${c[1]} ${c[2]}`, ...c] as const))(
    '%s',
    async (_n, call, method, url, body, answer, result) => {
      f.answer(json(answer));
      expect(await call()).toEqual(result);
      expect(f.calls).toHaveLength(1);
      expect(f.calls[0]).toMatchObject({ method, url, body });
    },
  );

  it('asks only for the balance and also accepts the full bank view from an older Worker', async () => {
    const bank = { balance: 25, salaryToday: true, history: [{ tx: 'salary', amount: 25, at: 123 }] };
    f.answer(json({ balance: 0 }), json(bank), json(bank));
    expect(await api.balance('a/b')).toEqual({ balance: 0 });
    expect(await api.balance('a/b')).toEqual({ balance: 25 });
    expect(await api.bank('a/b')).toEqual(bank);
    expect(f.calls.map(({ url }) => url)).toEqual([
      '/api/houses/a%2Fb/bank?view=balance',
      '/api/houses/a%2Fb/bank?view=balance',
      '/api/houses/a%2Fb/bank',
    ]);
  });

  it('never replaces a balance with malformed data', async () => {
    f.answer(json({}), json({ balance: '25' }));
    await expect(api.balance('h')).rejects.toMatchObject({ code: 'invalid_response' });
    await expect(api.balance('h')).rejects.toMatchObject({ code: 'invalid_response' });
  });

  it('builds file links for viewing and downloading', () => {
    expect(api.fileUrl('h', 'f1')).toBe('/api/houses/h/files/f1?v=2');
    expect(api.fileUrl('h', 'f1', true)).toBe('/api/houses/h/files/f1?v=2&dl=1');
  });

  it('saves a file from a bare address in the Android and Windows apps, the only one the first releases accept', () => {
    const agent = vi.spyOn(navigator, 'userAgent', 'get');
    const file = ['a1b2c3d4e5', 'fAbCdEfGh1234567'] as const;
    const view = '/api/houses/a1b2c3d4e5/files/fAbCdEfGh1234567?v=2';
    for (const app of ['TangWongAndroid/1', 'TangWongWindows/1']) {
      agent.mockReturnValue(`Mozilla/5.0 ${app}`);
      // Site.kt and WebSite.cs of the released apps
      expect(api.fileUrl(...file, true)).toMatch(/^\/api\/houses\/[a-z0-9]{10}\/files\/f[A-Za-z0-9]{15}$/);
      expect(api.fileUrl(...file)).toBe(view);
    }
    for (const other of ['Mozilla/5.0', 'Mozilla/5.0 TangWongApple/1']) {
      agent.mockReturnValue(other);
      expect(api.fileUrl(...file, true)).toBe(`${view}&dl=1`);
    }
    agent.mockRestore();
  });
});

describe('api report pictures', () => {
  it('sends the report, then each picture as raw JPEG bytes for that report', async () => {
    f.answer(json({ id: 'abcdefghij012345' }, 201), json({ ok: true }, 201));
    expect(await api.report('idea', 'อยากได้ปุ่ม')).toEqual({ id: 'abcdefghij012345' });
    expect(f.calls[0]!.body).toEqual({ category: 'idea', message: 'อยากได้ปุ่ม' });
    const shot = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
    await api.reportImage('abcdefghij012345', shot);
    const c = f.calls[1]!;
    expect(c.method).toBe('PUT');
    expect(c.url).toBe('/api/reports/abcdefghij012345/images');
    expect(c.body).toBe(shot);
    expect(c.init.headers).toEqual({ 'Content-Type': 'image/jpeg' });
  });

  it('words the picture errors', () => {
    expect(errorText(new ApiError(400, 'image_too_large'))).toBe('รูปใหญ่เกินไป');
  });
});

describe('api uploads', () => {
  it('sends the file as raw bytes with its name, type and place in the query', async () => {
    const file = new File(['hello'], 'รูป 1.png', { type: 'image/png' });
    const shared = { id: 'f1', name: 'รูป 1.png' };
    f.answer(json({ file: shared }));
    expect(await api.upload('h', file, { ch: 3, parent: 7 })).toEqual(shared);
    const c = f.calls[0]!;
    expect(c.method).toBe('POST');
    expect(c.body).toBe(file);
    expect(c.init.headers).toEqual({ 'Content-Type': 'application/octet-stream' });
    const u = new URL(c.url, 'http://x');
    expect(u.pathname).toBe('/api/houses/h/files');
    expect(Object.fromEntries(u.searchParams)).toEqual({ name: 'รูป 1.png', type: 'image/png', ch: '3', parent: '7' });
  });

  it('names the other person when the file is for a private chat', async () => {
    f.answer(json({ file: { id: 'f3' } }));
    await api.upload('h', new File(['x'], 'a.png', { type: 'image/png' }), { dm: 'u1', parent: 2 });
    const u = new URL(f.calls[0]!.url, 'http://x');
    expect(Object.fromEntries(u.searchParams)).toEqual({ name: 'a.png', type: 'image/png', dm: 'u1', parent: '2' });
  });

  it('names a nameless, typeless file and leaves out a missing place', async () => {
    f.answer(json({ file: { id: 'f2' } }));
    await api.upload('h', new File([new Uint8Array(3)], ''));
    const u = new URL(f.calls[0]!.url, 'http://x');
    expect(Object.fromEntries(u.searchParams)).toEqual({ name: 'file', type: 'application/octet-stream' });
  });

  it('distinguishes a server error, a missing file on success, and a network failure', async () => {
    const file = new File(['x'], 'a.txt', { type: 'text/plain' });
    f.answer(json({ error: 'quota_full' }, 413));
    expect(await api.upload('h', file).catch((e: unknown) => e)).toMatchObject({ status: 413, code: 'quota_full' });
    for (const invalid of [{}, { file: null }, { file: { id: 1 } }, { file: { id: '' } }]) {
      f.answer(json(invalid, 201));
      await expect(api.upload('h', file)).rejects.toMatchObject({ status: 201, code: 'invalid_response' });
    }
    f.answer(new TypeError('offline'));
    expect(await api.upload('h', file).catch((e: unknown) => e)).toMatchObject({ status: 0, code: 'network' });
  });
});

describe('error text', () => {
  it('words known server codes in Thai and passes anything else through', () => {
    expect(errorText(new ApiError(403, 'not_member'))).toBe('ยังไม่ได้เป็นสมาชิก ขอลิงก์ชวนจากคนในบ้าน');
    expect(errorText(new ApiError(0, 'network'))).toBe('ต่อเน็ตไม่ได้ ลองใหม่อีกครั้ง');
    expect(errorText(new ApiError(400, 'loan_pair_limit'))).toMatch(/^ยืมกันค้างอยู่ครบ \d+ รายการแล้ว/);
    expect(errorText(new ApiError(418, 'teapot'))).toBe('teapot');
    expect(errorText(new ApiError(400, 'constructor'))).toBe('constructor');
    expect(errorText(new ApiError(0, 'timeout'))).toContain('ตรวจสอบผลของรายการ');
    expect(errorText(new ApiError(200, 'invalid_response'))).toContain('ตรวจสอบผลของรายการ');
    expect(errorText(new Error('พัง'))).toBe('พัง');
    expect(errorText('plain')).toBe('plain');
    expect(errorText(404)).toBe('404');
  });
});

describe('my houses', () => {
  const summary = { id: 'abcdefghij', name: 'One', at: 1, role: 'member' };
  const page = { uid: 'a', houses: [summary], next: 'a/b?c' };

  it('sends just the ids for recovery and encodes opaque page cursors', async () => {
    f.answer(json({ uid: 'a', ok: true }), json(page), json({ uid: 'a', houses: [], next: null }));
    expect(await api.rememberLegacy([summary.id])).toEqual({ uid: 'a', ok: true });
    expect(await api.myHouses()).toEqual(page);
    expect((await api.myHouses(page.next)).next).toBeNull();
    expect(f.calls[0]).toMatchObject({ method: 'POST', url: '/api/me/houses/sync', body: { ids: [summary.id] } });
    expect(f.calls.slice(1).map((c) => c.url)).toEqual(['/api/me/houses', '/api/me/houses?cursor=a%2Fb%3Fc']);
  });

  it('rejects incomplete pages, invalid summaries and a cursor that would loop', async () => {
    for (const patch of [
      { uid: '' },
      { houses: [null] },
      { houses: [{ ...summary, role: 'guest' }] },
      { houses: Array(21).fill(summary) },
      { next: 2 },
      { next: 'previous' },
    ]) {
      f.answer(json({ ...page, ...patch }));
      await expect(api.myHouses('previous')).rejects.toMatchObject({ code: 'invalid_response' });
    }
  });
});

it('stops multi-device erasure if the Worker did not acknowledge the correct stage', async () => {
  f.answer(json({ ok: true }), json({ more: true }), json({ ok: false }));
  await expect(api.eraseNextHouse('a')).rejects.toMatchObject({ code: 'invalid_response' });
  await expect(api.eraseNextHouse('a')).rejects.toMatchObject({ code: 'invalid_response' });
  await expect(api.deleteAccount('a')).rejects.toMatchObject({ code: 'invalid_response' });
});

describe('read-only AI connections', () => {
  it('calls the consent, authorize, apps, switch and audit endpoints', async () => {
    f.answer(
      json({ client: { name: 'A', host: 'h' }, houses: [], deny: 'x' }),
      json({ redirect: 'http://127.0.0.1/cb?code=c' }),
      json({ apps: [{ id: 'mg_1', name: 'A', at: 1, last: 0, houses: [] }] }),
      json({ ok: true }),
      json({ ok: true }),
      json({ rows: [{ at: 1, who: 'ก', app: 'A', tool: 'read_chat' }] }),
    );
    expect((await api.mcpConsent('client_id=mc_1')).client.name).toBe('A');
    const b = { client_id: 'mc_1', redirect_uri: 'http://127.0.0.1/cb', code_challenge: 'c', houses: ['abcdefghij'] };
    expect((await api.mcpAuthorize(b)).redirect).toContain('code=c');
    expect(await api.mcpApps()).toHaveLength(1);
    await api.mcpDisconnect('mg_1');
    await api.setAiRead('abcdefghij', true);
    expect(await api.aiAudit('abcdefghij')).toHaveLength(1);
    expect(f.calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      'GET /api/mcp/consent?client_id=mc_1',
      'POST /api/mcp/authorize',
      'GET /api/me/mcp-apps',
      'POST /api/me/mcp-apps/mg_1/delete',
      'PATCH /api/houses/abcdefghij/ai-read',
      'GET /api/houses/abcdefghij/ai-audit',
    ]);
    expect(f.calls[4]?.body).toEqual({ on: true });
  });
});
