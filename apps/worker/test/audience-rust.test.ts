import { isPrivateZone, SFU_MIN } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { planSfuScopes, sfuAnnouncements } from '../src/sfu';
import { planAudience } from '../src/spatial';
import { bytes, wasm } from '../src/wasm';
import { encodePenRelay } from '../src/wire';

function peer(sid: number, zone: string, x = 0, y = 0, call = false) {
  return { p: { sid, zone, x, y, call, pair: 0, grp: 0 } };
}
type Socket = ReturnType<typeof peer>;

function reference(peers: Socket[], source: Socket['p'], drawer?: number) {
  return peers.map(({ p }) => {
    const hear =
      isPrivateZone(p.zone) || isPrivateZone(source.zone)
        ? p.zone === source.zone
        : (p.x - source.x) ** 2 + (p.y - source.y) ** 2 <= 160 ** 2;
    const same = p.sid === source.sid;
    return Number(drawer === undefined ? same || hear : p.sid !== drawer && (same || hear || (p.call && source.call)));
  });
}

it('keeps order, private rooms, near-chat echo and pen exclusions across growing and shrinking rosters', () => {
  const zones = [
    'yard',
    'meet',
    'whisper',
    'rm1',
    'rm01',
    'rm4294967297',
    'under',
    'rm2',
    'upstairs',
    'rooftop',
    'backyard',
  ];
  const peers = Array.from({ length: 50 }, (_, i) =>
    peer(65535 - i, zones[i % zones.length]!, (i % 7) * 96 - 300, (i % 5) * 128 - 400, i % 3 !== 0),
  );
  const result = new Uint8Array(50);
  for (const n of [0, 1, 8, 9, 10, 20, 30, 50, 3]) {
    const all = peers.slice(0, n);
    for (const { p } of peers.slice(0, 12)) {
      for (const drawer of [undefined, p.sid, peers[0]!.p.sid]) {
        const plan = planAudience(p, all, result, drawer);
        expect(Array.from(plan.subarray(0, n))).toEqual(reference(all, p, drawer));
      }
    }
  }
});

it('copies decisions before binary pen encoding, keeping fractional distance and call rules intact', () => {
  const source = peer(1, 'yard', -96, -128, true);
  const viewers = [
    source,
    peer(2, 'yard'),
    peer(3, 'yard', 0.01),
    peer(4, 'meet', -96, -128),
    peer(5, 'rm4', 900, 900, true),
    peer(6, 'under', -96, -128),
  ];
  const plan = new Uint8Array(viewers.length);
  expect([...planAudience(source.p, viewers, plan)]).toEqual([1, 1, 0, 0, 0, 1]);
  planAudience(source.p, viewers, plan, 2);
  encodePenRelay(2, { at: 1, id: 1, c: [5, 6, 7, 8] });
  expect([...plan]).toEqual([1, 0, 0, 0, 1, 1]);
  expect([...planAudience(source.p, viewers, plan, 1)]).toEqual([0, 1, 0, 0, 1, 1]);
});

function scopes(peers: Socket[], meetings: Set<string>) {
  const rooms = peers.map(({ p }) => (p.grp || p.pair ? '' : meetings.has(p.zone) ? p.zone : p.call ? 'call' : ''));
  return rooms.map((room) => (rooms.filter((other) => other === room).length >= SFU_MIN ? room : ''));
}

it('counts each room separately and excludes private conversations at both SFU transitions', () => {
  const meetings = new Set(['meet', 'rm1', 'rm01', 'rm4294967297']);
  const rooms = [...meetings, 'yard'];
  const peers = Array.from({ length: 50 }, (_, i) => peer(i + 1, rooms[i % rooms.length]!, 0, 0, true));
  for (const size of [0, 8, 9, 10, 20, 30, 40, 45, 50]) {
    const all = peers.slice(0, size);
    const plan = planSfuScopes(all, meetings);
    bytes().fill(255, 0, size * 2);
    expect(plan).toEqual(scopes(all, meetings));
  }
  const sync = () => planSfuScopes(peers, meetings).filter(Boolean);
  expect(sync()).toHaveLength(50);
  peers[0]!.p.pair = 1;
  expect(sync()).toHaveLength(49);
  peers[5]!.p.grp = 1;
  expect(sync()).toHaveLength(40);
  peers[5]!.p.grp = 0;
  expect(sync()).toHaveLength(49);
  peers[0]!.p.pair = 0;
  meetings.delete('meet');
  expect(planSfuScopes(peers, meetings)).toEqual(scopes(peers, meetings));
  for (const { p } of peers) p.call = false;
  expect(sync()).toHaveLength(30);
});

it('bounds scratch and result sizes and does not truncate distinct meeting names', () => {
  const all = Array.from({ length: 255 }, (_, i) => peer(i + 1, `rm${i}`));
  const meetings = new Set(all.map(({ p }) => p.zone));
  expect(planSfuScopes(all.slice(0, 254), meetings)).toEqual(Array(254).fill(''));
  expect(() => planSfuScopes(all, meetings)).toThrow(RangeError);
  const source = all[0]!.p;
  expect(() => planAudience(source, all, new Uint8Array(1))).toThrow(RangeError);
  expect(() => planAudience(source, Array<Socket>(4000).fill(all[0]!), new Uint8Array(4000))).toThrow(RangeError);
  expect(wasm.audience_plan(0, 0, 0, 0, 0, 0xffffffff)).toBe(0);
  expect(wasm.audience_sfu(255, SFU_MIN)).toBe(0);
});

it('groups changed SFU scopes by exact name, preserving per-socket order and private state', () => {
  for (const [size, count] of [
    [0, 0],
    [1, 2],
    [9, 6],
    [17, 6],
    [18, 6],
    [50, 5],
    [50, 6],
    [254, 508],
  ] as const) {
    const all = Array.from({ length: size }, (_, i) => ({
      p: {
        sid: 65535 - i,
        sfu:
          i % 7 === 0
            ? undefined
            : {
                scope: ['meet', 'rm1', 'rm01', 'call'][i % 4]!,
                ready: i % 3 === 0,
                epoch: i + 1,
                rev: i + 2,
                kinds: ['mic' as const],
                trackRevs: { mic: i + 3 },
                tx: { id: 'private', mids: ['0'] },
              },
      },
    }));
    // Cover both a low and a high slot. Leave 'call' unchanged.
    const names = Array.from({ length: count }, (_, i) => String(i));
    if (count >= 5) {
      names[0] = 'rm01';
      names[2] = 'rm1';
      names[count - 1] = 'meet';
    }
    const changed = new Set(names);
    const groups = sfuAnnouncements(all, changed);
    bytes().fill(255);
    const expected = Array.from(changed).flatMap((scope) => {
      const recipients = all.filter(({ p }) => p.sfu?.scope === scope);
      const members = recipients
        .filter(({ p }) => p.sfu?.ready)
        .map(({ p }) => ({
          sid: p.sid,
          rev: p.sfu!.rev,
          kinds: ['mic'],
          trackRevs: p.sfu!.trackRevs,
        }));
      const joining = recipients.filter(({ p }) => !p.sfu?.ready).map(({ p }) => p.sid);
      return recipients.length ? [{ scope, members, joining, recipients }] : [];
    });
    expect(groups).toEqual(expected);
    for (const row of groups) expect(JSON.stringify(row.members)).not.toContain('private');
  }
  expect(() => sfuAnnouncements([], new Set(['x']))).toThrow(RangeError);
  expect(wasm.sfu_announcements(255, 0)).toBe(-1);
});
