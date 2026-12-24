import { env } from 'cloudflare:test';
import type { SfuMessage, SfuRequest, SfuRoom, SpaceServerMsg } from '@tangwong/protocol';
import { afterEach, expect, it, vi } from 'vitest';
import { SfuRooms, type SfuState } from '../src/sfu';
import { connect, newHouse, signup } from './helpers';

afterEach(() => vi.restoreAllMocks());

function setup(count = 9, enabled = true) {
  const sockets = Array.from({ length: count }, (_, i) => {
    let p = {
      sid: i + 1,
      zone: 'yard',
      pair: 0,
      call: true,
      grp: undefined as number | undefined,
      sfu: undefined as SfuState | undefined,
    };
    const ws = {
      serializeAttachment: (v: typeof p) => {
        p = structuredClone(v);
      },
      deserializeAttachment: () => structuredClone(p),
    } as unknown as WebSocket;
    const msgs: SfuMessage[] = [];
    return {
      ws,
      msgs,
      get p() {
        return p;
      },
    };
  });
  const tasks: Promise<void>[] = [];
  const conf = { ...env, SFU_APP_ID: 'local', SFU_APP_SECRET: enabled ? crypto.randomUUID() : '' };
  const manager = () =>
    new SfuRooms(
      conf,
      () => sockets,
      (ws, m) => {
        sockets.find((s) => s.ws === ws)!.msgs.push(m);
      },
      (p) => tasks.push(p),
    );
  const rooms = manager();
  const sync = () => rooms.reconcile(new Set(['meet', 'rm1']));
  sync();
  const a = sockets[0]!;
  const b = sockets[1]!;
  let req = 0;
  async function send(who: typeof a, action: SfuRequest['action'], epoch = who.p.sfu?.epoch ?? 1, server = rooms) {
    const id = ++req;
    await server.handle(who.ws, { v: 1, t: 'sfu', epoch, req: id, action });
    const m = who.msgs.find((m) => m.t === 'sfu.result' && m.req === id);
    if (m?.t !== 'sfu.result') throw new Error('no answer');
    return m;
  }
  return { rooms, manager, sockets, a, b, tasks, send, sync };
}

function stub() {
  let i = 0;
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const path = String(url);
    expect(path.startsWith('https://rtc.live.cloudflare.com/v1/apps/local/sessions/')).toBe(true);
    expect(new Headers(init?.headers).has('authorization')).toBe(true);
    expect(init?.method).toBe(path.endsWith('/new') ? 'POST' : 'PUT');
    expect(init?.redirect).toBe('manual');
    if (!init?.body) return Response.json({ sessionId: `private-${++i}` });
    const body = JSON.parse(String(init.body));
    if (path.endsWith('renegotiate')) return Response.json({});
    const sub = body.tracks[0].location === 'remote';
    return Response.json({
      tracks: body.tracks.map((t: { mid?: string }, n: number) => ({ ...t, mid: t.mid ?? String(7 + n) })),
      sessionDescription: { type: sub ? 'offer' : 'answer', sdp: 'from-sfu' },
    });
  });
}
const ready = { op: 'ready' } as const;
const pub: SfuRequest['action'] = {
  op: 'publish',
  sdp: 'offer',
  tracks: [
    { kind: 'mic', mid: '0' },
    { kind: 'cam', mid: '1' },
  ],
};
const pull = (rev: number, sid = 1): SfuRequest['action'] => ({ op: 'pull', tracks: [{ kind: 'mic', sid, rev }] });

it('rejects zero and accepts both endpoints of the SFU key range', () => {
  vi.spyOn(crypto, 'getRandomValues')
    .mockReturnValueOnce(new Uint32Array([0]))
    .mockReturnValueOnce(new Uint32Array([0xffff_ffff]))
    .mockReturnValueOnce(new Uint32Array([2]));
  expect(setup().a.p.sfu).toMatchObject({ epoch: 2_147_483_647, rev: 1 });
});

it('does not offer the service in small calls, with partial configuration or to members of a private conversation', async () => {
  expect(setup(8).a.msgs).toHaveLength(0);
  expect(setup(10, false).a.msgs).toHaveLength(0);
  const { a, b, sync, send } = setup(10);
  const old = a.p.sfu!.epoch;
  a.p.grp = 2;
  sync();
  expect(a.msgs.at(-1)).toMatchObject({ t: 'sfu.room', room: null });
  expect(b.p.sfu?.scope).toBe('call');
  expect((await send(a, ready, old)).ok).toBe(false);
  b.p.pair = 5;
  sync();
  expect(b.p.sfu).toBeUndefined();
});

it('authorizes the current meeting only and invalidates old epochs, revocations and cross-room references', async () => {
  const { a, b, sockets, sync, send } = setup(19);
  const old = a.p.sfu!.epoch;
  for (const s of sockets.slice(0, 9)) s.p.zone = 'rm1';
  sync();
  expect(a.p.sfu?.scope).toBe('rm1');
  expect(await send(a, ready, old)).toMatchObject({ ok: false });
  const api = stub();
  await send(a, pub);
  await send(a, ready);
  await send(b, ready);
  const other = sockets[10]!;
  await send(other, ready);
  expect((await send(other, pull(a.p.sfu!.rev))).stale).toBe(true);
  expect((await send(b, pull(a.p.sfu!.rev + 1))).stale).toBe(true);
  expect((await send(a, pull(a.p.sfu!.rev))).stale).toBe(true);
  expect(api).toHaveBeenCalledTimes(2);
  a.p.zone = 'meet';
  sync();
  expect(b.p.sfu).toBeUndefined();
  expect(api.mock.calls.at(-1)![0]).toContain('tracks/close');
});

it('serializes exchanges, publishes only after readiness and resumes from attachments after hibernation', async () => {
  const api = stub();
  const { a, b, send, manager, tasks } = setup();
  expect(await send(a, pub)).toMatchObject({ ok: true, sdp: 'from-sfu' });
  expect(b.msgs).toHaveLength(1);
  await send(a, ready);
  expect(JSON.stringify(b.msgs)).not.toContain('private-');
  expect(b.msgs.at(-1)).toMatchObject({ room: { members: [{ sid: 1, kinds: ['mic', 'cam'] }] } });
  await send(b, ready);
  const next = manager();
  const result = await send(b, pull(a.p.sfu!.rev), b.p.sfu!.epoch, next);
  expect(result).toMatchObject({ ok: true, sdp: 'from-sfu', mids: ['7'] });
  expect(JSON.parse(String(api.mock.calls.at(-1)![1]!.body))).toEqual({
    tracks: [{ location: 'remote', sessionId: 'private-1', trackName: 'mic' }],
  });
  expect(await send(b, { op: 'answer', sdp: 'answer' })).toMatchObject({ ok: true });
  expect(await send(b, { op: 'trim', sdp: 'offer', mids: ['7'] })).toMatchObject({ ok: true, sdp: 'from-sfu' });
  expect(b.p.sfu?.rx?.mids).toEqual([]);
  expect(await send(a, { op: 'reset' })).toMatchObject({ ok: true });
  await Promise.all(tasks);
  expect(a.p.sfu?.ready).toBe(false);
  expect(api.mock.calls.at(-1)![0]).toContain('/private-1/tracks/close');
});

it('rejects overlapping mutations and never restores a superseded audience after an in-flight fetch', async () => {
  const { a, b, send, sync, tasks } = setup(10);
  const api = stub();
  let resolve!: (r: Response) => void;
  api.mockImplementationOnce(
    () =>
      new Promise<Response>((r) => {
        resolve = r;
      }),
  );
  const pending = send(a, pub);
  expect((await send(a, ready)).ok).toBe(false);
  a.p.call = false;
  sync();
  resolve(Response.json({ sessionId: 'old-session' }));
  expect((await pending).ok).toBe(false);
  expect(a.p.sfu).toBeUndefined();
  expect(b.p.sfu?.ready).toBeFalsy();
  await Promise.all(tasks);
  expect(api).toHaveBeenCalledTimes(1); // No tracks were published once the audience was withdrawn.
});

it('denies malformed mutations and cleans up partial allocations without disclosing vendor errors', async () => {
  const { a, b, send, tasks } = setup();
  const api = stub();
  expect((await send(a, { op: 'answer', sdp: 'x' })).ok).toBe(false);
  expect((await send(b, { op: 'trim', sdp: 'x', mids: ['123'] })).ok).toBe(false);
  expect(api).not.toHaveBeenCalled();
  api
    .mockResolvedValueOnce(Response.json({ sessionId: 'partial' }))
    .mockResolvedValueOnce(Response.json({ tracks: [{ mid: '0' }, { errorCode: 'rejected' }] }));
  expect((await send(a, pub)).ok).toBe(false);
  await Promise.all(tasks);
  expect(api.mock.calls.at(-1)![0]).toContain('/partial/tracks/close');
  api.mockResolvedValueOnce(new Response('sensitive upstream failure', { status: 503 }));
  expect((await send(b, pub)).ok).toBe(false);
  expect(JSON.stringify(b.msgs)).not.toContain('sensitive');
});

it.each(['yard', 'meet'])(
  'uses live house attachments to switch at nine and return to mesh at eight in %s',
  async (zone) => {
    const owner = await signup('ทดสอบ');
    const house = await newHouse(owner.cookie);
    const clients = [];
    for (let i = 0; i < 10; i++) {
      const client = await connect<SpaceServerMsg>(`/api/houses/${house.id}/ws`, owner.cookie);
      await client.next('welcome');
      clients.push(client);
    }
    const a = clients[0]!;
    const outside = clients[9]!;
    for (const client of clients.slice(0, 9))
      client.send({
        t: 'state',
        zone,
        status: 'free',
        mic: false,
        cam: false,
        share: false,
        sit: false,
        lock: false,
        call: zone === 'yard',
      });
    const room = (await a.next('sfu.room')).room as SfuRoom;
    expect(room.scope).toBe(zone === 'yard' ? 'call' : 'meet');
    expect(outside.msgs.some((m) => m.t === 'sfu.room')).toBe(false);
    a.send({ t: 'sfu', req: 1, epoch: room.epoch, action: ready });
    expect((await a.next('sfu.result')).ok).toBe(true);
    outside.send({ t: 'sfu', req: 2, epoch: room.epoch, action: ready });
    expect((await outside.next('sfu.result')).ok).toBe(false);
    const late = await connect<SpaceServerMsg>(`/api/houses/${house.id}/ws`, owner.cookie);
    expect(JSON.stringify((await late.next('welcome')).peers)).not.toContain('sfu');
    clients[8]!.ws.close();
    expect((await a.next('sfu.room', (m) => !m.room)).room).toBeNull();
    for (const c of [...clients, late]) c.ws.close();
  },
);

it('rebuilds only the receiver on partial pull and closes the successful allocations', async () => {
  const { a, b, send, tasks } = setup();
  const api = stub();
  for (const p of [a, b]) {
    await send(p, pub);
    await send(p, ready);
  }
  const tx = b.p.sfu!.tx;
  const rev = a.p.sfu!.rev;
  api
    .mockResolvedValueOnce(Response.json({ sessionId: 'rx' }))
    .mockResolvedValueOnce(Response.json({ tracks: [{ mid: '1' }, { errorCode: 'notFound' }] }));
  expect(
    await send(b, {
      op: 'pull',
      tracks: [
        { sid: 1, kind: 'mic', rev },
        { sid: 1, kind: 'cam', rev },
      ],
    }),
  ).toMatchObject({ ok: false, retryReceiver: true });
  await Promise.all(tasks);
  expect(b.p.sfu!.ready).toBe(true);
  expect(b.p.sfu!.tx).toEqual(tx);
  expect(JSON.parse(String(api.mock.calls.at(-1)![1]!.body))).toEqual({ force: true, tracks: [{ mid: '1' }] });
  expect((await send(b, pull(rev))).ok).toBe(true);
});

it('retries only unresolved track closures and never republishes while an obsolete connection is retiring', async () => {
  const { a, b, send, tasks } = setup();
  const api = stub();
  await send(a, ready);
  await send(a, pub);
  expect(b.msgs.at(-1)).toMatchObject({ room: { members: [] } });
  await send(a, ready);
  api.mockResolvedValueOnce(Response.json({ tracks: [{ mid: '0' }, { mid: '1', errorCode: 'transient' }] }));
  await send(a, { op: 'reset' });
  await Promise.all(tasks);
  expect(JSON.parse(String(api.mock.calls.at(-1)![1]!.body))).toEqual({ force: true, tracks: [{ mid: '1' }] });
});

it('maps unordered remote tracks by source and accepts closing an already absent track', async () => {
  const { a, b, send, tasks } = setup();
  const api = stub();
  await send(a, pub);
  await send(a, ready);
  await send(b, ready);
  const { rev, tx } = a.p.sfu!;
  api.mockResolvedValueOnce(Response.json({ sessionId: 'subscriber' }));
  api.mockResolvedValueOnce(
    Response.json({
      tracks: [
        { sessionId: tx!.id, trackName: 'cam', mid: '3' },
        { sessionId: tx!.id, trackName: 'mic', mid: '2' },
      ],
      sessionDescription: { type: 'offer', sdp: 'from-sfu' },
    }),
  );
  expect(
    await send(b, {
      op: 'pull',
      tracks: [
        { sid: 1, kind: 'mic', rev },
        { sid: 1, kind: 'cam', rev },
      ],
    }),
  ).toMatchObject({ ok: true, mids: ['2', '3'] });
  await send(b, { op: 'answer', sdp: 'answer' });
  api.mockResolvedValueOnce(
    Response.json({
      tracks: [{ mid: '3', errorCode: 'close_track_error' }],
      sessionDescription: { type: 'answer', sdp: 'from-sfu' },
    }),
  );
  expect(await send(b, { op: 'trim', mids: ['3'], sdp: 'offer' })).toMatchObject({ ok: true, sdp: 'from-sfu' });
  expect(b.p.sfu!.rx?.mids).toEqual(['2']);
  api.mockResolvedValueOnce(Response.json({ tracks: [{ mid: '2', errorCode: 'close_track_error' }] }));
  const before = api.mock.calls.length;
  await send(b, { op: 'reset' });
  await Promise.all(tasks);
  expect(api.mock.calls.length).toBe(before + 1);
});

it('withdraws an offer when the source leaves while its subscription is being allocated', async () => {
  const { a, b, sync, send, tasks } = setup(10);
  const api = stub();
  await send(a, pub);
  await send(a, ready);
  await send(b, ready);
  api.mockResolvedValueOnce(Response.json({ sessionId: 'subscriber' })).mockImplementationOnce(async () => {
    a.p.call = false;
    sync();
    return Response.json({ tracks: [{ mid: '9' }], sessionDescription: { type: 'offer', sdp: 'obsolete' } });
  });
  const reply = await send(b, pull(a.p.sfu!.rev));
  expect(reply).toMatchObject({ ok: false, retryReceiver: true });
  expect(reply.sdp).toBeUndefined();
  expect(b.p.sfu!.ready).toBe(true);
  expect(b.p.sfu!.rx).toBeUndefined();
  await Promise.all(tasks);
  expect(api.mock.calls.at(-1)![0]).toContain('/subscriber/tracks/close');
});

it.each(['duplicate', 'mute', 'camera', 'room'])(
  'retires a multi-track offer after %s without returning stale media',
  async (change) => {
    const { a, b, sync, send, tasks } = setup(10);
    const api = stub();
    await send(a, pub);
    await send(a, ready);
    await send(b, ready);
    const { rev, tx } = a.p.sfu!;
    const tracks = [
      { sid: 1, kind: 'mic', rev },
      { sid: 1, kind: 'cam', rev },
    ] as const;
    api.mockResolvedValueOnce(Response.json({ sessionId: 'subscriber' })).mockImplementationOnce(async () => {
      if (change === 'mute') a.p.sfu!.kinds = ['cam'];
      if (change === 'camera') {
        a.p.sfu!.rev = rev === 1 ? 2 : 1;
        a.p.sfu!.trackRevs = { mic: rev };
      }
      if (change === 'room') {
        a.p.zone = 'rm1';
        sync();
      }
      return Response.json({
        tracks: [
          { sessionId: tx!.id, trackName: 'cam', mid: '3' },
          { sessionId: tx!.id, trackName: change === 'duplicate' ? 'cam' : 'mic', mid: '2' },
        ],
        sessionDescription: { type: 'offer', sdp: 'obsolete' },
      });
    });
    const reply = await send(b, { op: 'pull', tracks: [...tracks] });
    expect(reply).toMatchObject({ ok: false, retryReceiver: true });
    expect(reply.sdp).toBeUndefined();
    expect(reply.mids).toBeUndefined();
    await Promise.all(tasks);
    const cleanup = api.mock.calls.find(([url]) => String(url).endsWith('/subscriber/tracks/close'));
    expect(JSON.parse(String(cleanup?.[1]?.body))).toEqual({ force: true, tracks: [{ mid: '3' }, { mid: '2' }] });
  },
);

it('changes only the requested publication on a live SFU session and authorizes legacy and per-track revisions', async () => {
  const api = stub();
  const { a, b, sockets, send, manager } = setup();
  const other = sockets[2]!;
  await send(a, pub);
  for (const p of [a, b, other]) await send(p, ready);
  const original = a.p.sfu!;
  expect(b.msgs.at(-1)).toMatchObject({ room: { incremental: true } });
  const edit = async (action: SfuRequest['action']) => {
    // Advance only the test socket's cooldown. Exercise the attachment as a fresh DO instance would.
    a.p.sfu!.lastPublish = Date.now() - 1000;
    expect(await send(a, action, a.p.sfu!.epoch, manager())).toMatchObject({ ok: true, sdp: 'from-sfu' });
    expect(a.p.sfu?.tx?.id).toBe(original.tx!.id);
    expect(a.p.sfu?.ready).toBe(true);
    expect(a.p.sfu?.trackRevs?.mic).toBe(original.rev);
  };
  await edit({ op: 'extend', tracks: [{ kind: 'screen', mid: '2' }], sdp: 'offer' });
  expect(api.mock.calls.at(-1)![0]).toContain('/private-1/tracks/new');
  expect(JSON.parse(String(api.mock.calls.at(-1)![1]!.body)).tracks).toEqual([
    { location: 'local', trackName: 'screen', mid: '2' },
  ]);
  const screenRev = a.p.sfu!.rev;
  await edit({ op: 'withdraw', kinds: ['cam'], sdp: 'offer' });
  expect(api.mock.calls.at(-1)![0]).toContain('/private-1/tracks/close');
  expect(JSON.parse(String(api.mock.calls.at(-1)![1]!.body))).toMatchObject({ force: false, tracks: [{ mid: '1' }] });
  expect(a.p.sfu!.tx?.mids).toEqual(['0', '2']);
  expect(b.msgs.at(-1)).toMatchObject({
    room: {
      members: expect.arrayContaining([
        expect.objectContaining({
          sid: 1,
          kinds: ['mic', 'screen'],
          trackRevs: { mic: original.rev, screen: screenRev },
        }),
      ]),
    },
  });
  await edit({ op: 'extend', tracks: [{ kind: 'cam', mid: '3' }], sdp: 'offer' });
  const oldCam = { kind: 'cam', sid: 1, rev: original.rev } as const;
  expect(await send(b, { op: 'pull', tracks: [oldCam] })).toMatchObject({ stale: true });
  expect(await send(b, pull(original.rev))).toMatchObject({ ok: true });
  expect(await send(other, pull(a.p.sfu!.rev))).toMatchObject({ ok: true });
  expect(JSON.stringify(b.msgs)).not.toContain('private-');
});

it('rejects a duplicate publication kind or mid and an attempt to withdraw an absent track', async () => {
  const api = stub();
  const { sockets, send, tasks } = setup();
  const invalid: SfuRequest['action'][] = [
    { op: 'extend', tracks: [{ kind: 'cam', mid: '3' }], sdp: 'offer' },
    { op: 'extend', tracks: [{ kind: 'screen', mid: '1' }], sdp: 'offer' },
    { op: 'withdraw', kinds: ['screen'], sdp: 'offer' },
    { op: 'withdraw', kinds: ['mic', 'cam'], sdp: 'offer' },
  ];
  for (const [i, action] of invalid.entries()) {
    const p = sockets[i]!;
    await send(p, pub);
    await send(p, ready);
    p.p.sfu!.lastPublish = Date.now() - 1000;
    expect(await send(p, action)).toMatchObject({ ok: false });
  }
  await Promise.all(tasks);
  expect(api.mock.calls.filter(([url]) => String(url).endsWith('/tracks/new'))).toHaveLength(invalid.length);
});

it('uses one synchronous roster and keeps ready members in their own scope on concurrent meeting changes', async () => {
  const { sockets, send, sync } = setup(30);
  for (const s of sockets.slice(0, 10)) s.p.zone = 'meet';
  for (const s of sockets.slice(10, 20)) s.p.zone = 'rm1';
  sync();
  for (const i of [0, 3, 11, 15, 27]) await send(sockets[i]!, ready);
  const unaffected = sockets[26]!.msgs.length;
  sockets[0]!.p.zone = 'rm1';
  sockets[11]!.p.zone = 'meet';
  const snapshot = vi.fn(() => sockets);
  const outbound = new Map<WebSocket, SfuMessage>();
  const server = new SfuRooms(
    { ...env, SFU_APP_ID: 'local', SFU_APP_SECRET: crypto.randomUUID() },
    snapshot,
    (ws, msg) => outbound.set(ws, msg),
    () => {},
  );
  server.reconcile(new Set(['meet', 'rm1']));
  expect(snapshot).toHaveBeenCalledTimes(1);
  expect(outbound.size).toBe(20);
  expect(outbound.has(sockets[26]!.ws)).toBe(false);
  expect(sockets[26]!.msgs).toHaveLength(unaffected);
  for (const s of sockets.slice(0, 20)) {
    const room = s.p.zone;
    expect(outbound.get(s.ws)).toMatchObject({
      t: 'sfu.room',
      room: {
        scope: room,
        epoch: s.p.sfu!.epoch,
        members: [{ sid: room === 'meet' ? 4 : 16 }],
        joining: room === 'meet' ? [2, 3, 5, 6, 7, 8, 9, 10, 12] : [1, 11, 13, 14, 15, 17, 18, 19, 20],
      },
    });
  }
});
