import type { MonitorCloud, MonitorPeople, MonitorPerson } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import {
  hm,
  hours,
  newcomers,
  PEOPLE_MEASURES,
  peopleDays,
  ranked,
  showPeople,
  size,
  sortPeople,
  sum,
  total,
  traffic,
  users,
} from '../src/lib/monitor-people';
import { cloudDays, slot } from '../src/lib/monitor-status';

const DAY = 86_400_000;
const now = Date.UTC(2026, 11, 16, 5); // 12:00 in Bangkok
const today = slot(now);
const person = (name: string, values: Record<string, number>, days: number[], extra: Partial<MonitorPerson> = {}) =>
  ({ name, houses: ['บ้านเล่น'], days, values, ...extra }) as MonitorPerson;
const measure = (key: string) => PEOPLE_MEASURES.find((m) => m.key === key)!;

describe('people formatting', () => {
  it('writes seconds as Thai hours and minutes, and bytes in decimal units', () => {
    expect(hm(42)).toBe('42 วินาที');
    expect(hm(59 * 60)).toBe('59 นาที');
    expect(hm(2 * 3600)).toBe('2 ชม.');
    expect(hm(2 * 3600 + 5 * 60)).toBe('2 ชม. 5 นาที');
    expect(size(512)).toBe('512 B');
    expect(size(1_500)).toBe('1.5 KB');
    expect(size(250_000_000)).toBe('250 MB');
    expect(size(3e15)).toBe('3000 TB');
    expect(showPeople({ unit: 'count' }, undefined)).toBe('ไม่มีข้อมูล');
    expect(showPeople({ unit: 'count' }, 1234)).toBe('1,234');
    expect(showPeople({ unit: 'sec' }, 120)).toBe('2 นาที');
    expect(showPeople({ unit: 'bytes' }, 2e9)).toBe('2.0 GB');
    expect(size(40_000_000)).toBe('40 MB');
  });
});

describe('values', () => {
  const v = {
    online: 100,
    'f.chat': 3,
    'f.poke': 5,
    'f.zero': 0,
    'n.p2p.audio.u': 10,
    'n.p2p.audio.d': 20,
    'n.sfu.screen.d': 7,
    'n.bad': 1,
    'hr.21': 4,
  };
  it('sums, ranks and splits traffic by path and kind', () => {
    expect(sum(v, 'f.')).toBe(8);
    expect(ranked(v, 'f.')).toEqual([
      ['poke', 5],
      ['chat', 3],
    ]);
    expect(traffic(v)).toEqual({ audio: [10, 20], screen: [0, 7] });
    expect(traffic(v, 'sfu')).toEqual({ screen: [0, 7] });
    expect(hours(v)[21]).toBe(4);
    expect(hours(v)).toHaveLength(24);
  });

  it('adds people together and counts who used each thing', () => {
    const list = [person('ก', { 'f.chat': 2, online: 5 }, []), person('ข', { 'f.chat': 1, 'f.poke': 0 }, [])];
    expect(total(list)).toEqual({ 'f.chat': 3, online: 5, 'f.poke': 0 });
    expect([...users(list, 'f.')]).toEqual([['chat', 2]]);
  });
});

describe('days', () => {
  const data: MonitorPeople = {
    at: now,
    from: today - 3 * DAY,
    days: 4,
    houses: { used: 1, read: 1, partial: false },
    people: [],
    daily: [
      { day: today - 2 * DAY, people: 2, values: { online: 60, 'n.p2p.audio.u': 5, 'n.turn.video.d': 6 } },
      { day: today, people: 1, values: {} },
    ],
  };
  it('leaves days before anything was kept as gaps and fills quiet days after with zero', () => {
    expect(peopleDays(data, measure('people'), now).map((p) => p.value)).toEqual([undefined, 2, 0, 1]);
    const net = peopleDays(data, measure('net'), now);
    expect(net[1]).toMatchObject({ value: 11, parts: [5, 6, 0] });
    expect(net[2]).toMatchObject({ value: 0, parts: [0, 0, 0] });
    expect(peopleDays({ ...data, daily: [] }, measure('online'), now).every((p) => p.value === undefined)).toBe(true);
    for (const m of PEOPLE_MEASURES) expect(m.of({ people: 0, values: {} })).toBe(0);
  });

  it('counts newcomers and those who came back on a later day', () => {
    const list = [
      person('ใหม่กลับมา', {}, [today - DAY, today], { joined: today - DAY + 1000 }),
      person('ใหม่ครั้งเดียว', {}, [today], { joined: today + 1000 }),
      person('เก่า', {}, [today], { joined: today - 40 * DAY }),
      person('ออกไปแล้ว', {}, [today]),
    ];
    expect(newcomers(list, today - 3 * DAY)).toEqual({ fresh: 2, back: 1 });
  });
});

describe('sorting', () => {
  const list = [
    person('บี', { online: 10, 'n.p2p.audio.u': 9, 'f.chat': 1 }, [1]),
    person('เอ', { online: 30, talk: 4 }, [1, 2, 3]),
    person('ซี', { online: 10, 'f.chat': 4 }, [1, 2], { houses: ['ห้องลับ'] }),
  ];
  const names = (l: MonitorPerson[]) => l.map((p) => p.name);
  it('orders by the chosen value, ties by name, and filters by name or house', () => {
    expect(names(sortPeople(list, 'online'))).toEqual(['เอ', 'ซี', 'บี']);
    expect(names(sortPeople(list, 'days'))).toEqual(['เอ', 'ซี', 'บี']);
    expect(names(sortPeople(list, 'net'))).toEqual(['บี', 'ซี', 'เอ']);
    expect(names(sortPeople(list, 'features'))).toEqual(['ซี', 'บี', 'เอ']);
    expect(names(sortPeople(list, 'talk'))).toEqual(['เอ', 'ซี', 'บี']);
    expect(names(sortPeople(list, 'name'))).toEqual(['ซี', 'บี', 'เอ']);
    expect(names(sortPeople(list, 'online', ' ห้องลับ '))).toEqual(['ซี']);
    expect(names(sortPeople(list, 'online', 'เอ'))).toEqual(['เอ']);
  });
});

describe('cloud days', () => {
  const at = Date.UTC(2026, 11, 16, 9);
  const day = Date.UTC(2026, 11, 16);
  const service = (egress: number) => ({ month: { egress, ingress: 0 }, days: [{ day, egress, ingress: 1 }] });
  it('stacks TURN and SFU per UTC day and leaves a gap when neither could be read', () => {
    const both: MonitorCloud = { at, configured: true, turn: service(5), sfu: service(7) };
    const points = cloudDays(both, at);
    expect(points).toHaveLength(30);
    expect(points.at(-1)).toEqual({ at: day, value: 12, parts: [5, 7] });
    expect(points[0]).toEqual({ at: day - 29 * DAY, value: 0, parts: [0, 0] });
    expect(cloudDays({ ...both, sfu: null }, at).at(-1)).toEqual({ at: day, value: 5, parts: [5, 0] });
    expect(cloudDays({ ...both, turn: null, sfu: null }, at).at(-1)).toEqual({ at: day });
  });
});
