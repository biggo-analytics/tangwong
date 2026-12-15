import type { MonitorAnalytics, MonitorLive, MonitorOverview } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import {
  ago,
  axisTop,
  bytes,
  capacity,
  duration,
  environment,
  findings,
  overall,
  percent,
  quality,
  series,
  worst,
} from '../src/lib/monitor-status';

const NOW = Date.UTC(2026, 11, 15, 13, 0);
const overview = (over: Partial<MonitorOverview> = {}): MonitorOverview => ({
  operator: false,
  linkedAccounts: 4,
  at: NOW,
  total: 3,
  directoryBytes: 1024,
  musicUnits: 0,
  musicLimit: 9000,
  flags: { newHouses: true, musicSearch: true, reports: true },
  queue: [],
  capacity: 50,
  houses: [],
  unavailable: [],
  next: null,
  operations: { incidents: [], changes: [] },
  ...over,
});
const live = (counts: MonitorLive['counts'] = {}, over: Partial<MonitorLive> = {}): MonitorLive => ({
  at: NOW,
  until: NOW,
  known: 1,
  sampled: 1,
  users: 1,
  homes: 1,
  connections: 1,
  rooms: 0,
  meeting: 0,
  microphones: 0,
  cameras: 0,
  shares: 0,
  games: 0,
  counts,
  ...over,
});
const metric = (counts: MonitorLive['counts'], label: string) =>
  quality(counts)
    .flatMap((g) => g.metrics)
    .find((m) => m.label === label)!;

describe('formatting', () => {
  it('formats numbers, rates, durations and sizes for Thai operators', () => {
    expect(percent(0.005)).toBe('0.5%');
    expect(percent(0.26)).toBe('26%');
    expect(duration(182.4)).toBe('182 ms');
    expect(duration(1450)).toBe('1.5 วินาที');
    expect(bytes(1)).toBe('1 KiB');
    expect(bytes(5 * 1048576)).toBe('5.00 MiB');
    expect(bytes(200 * 1048576)).toBe('200 MiB');
  });

  it('says how long ago in coarse steps and never in the future', () => {
    expect(ago(NOW + 5000, NOW)).toBe('เมื่อสักครู่');
    expect(ago(NOW - 59_000, NOW)).toBe('เมื่อสักครู่');
    expect(ago(NOW - 5 * 60_000, NOW)).toBe('5 นาทีที่แล้ว');
    expect(ago(NOW - 3 * 3_600_000, NOW)).toBe('3 ชั่วโมงที่แล้ว');
    expect(ago(NOW - 26 * 3_600_000, NOW)).toBe('1 วันที่แล้ว');
  });

  it('picks round axis tops so the middle gridline is whole', () => {
    expect([0, 2, 3, 5, 9, 10, 11, 39, 100, 101].map(axisTop)).toEqual([2, 2, 4, 6, 10, 10, 20, 40, 100, 200]);
  });
});

describe('levels', () => {
  it('takes the most serious level and ignores informational ones', () => {
    expect(worst([])).toBe('none');
    expect(worst(['info', 'none'])).toBe('none');
    expect(worst(['ok', 'info'])).toBe('ok');
    expect(worst(['ok', 'bad', 'warn'])).toBe('bad');
    expect(worst([], 'ok')).toBe('ok');
  });

  it('marks a house full, nearly full, in use or empty', () => {
    expect(capacity(50, 50)).toEqual({ level: 'bad', text: 'เต็ม' });
    expect(capacity(45, 50)).toEqual({ level: 'warn', text: 'ใกล้เต็ม' });
    expect(capacity(3, 50)).toEqual({ level: 'ok', text: 'มีที่ว่าง' });
    expect(capacity(0, 50)).toEqual({ level: 'info', text: 'ว่าง' });
  });
});

describe('quality', () => {
  it('shows no samples as none instead of a healthy zero', () => {
    const groups = quality({});
    expect(groups.map((g) => g.title)).toEqual(['การเข้าบ้าน', 'API', 'เสียงและวิดีโอ']);
    expect(groups.map((g) => g.level)).toEqual(['ok', 'none', 'none']);
    expect(metric({}, 'เวลาตอบเฉลี่ย')).toMatchObject({ value: '—', level: 'none' });
    expect(metric({}, 'แพ็กเก็ตหายสะสม')).toMatchObject({ value: '—', level: 'none' });
    expect(metric({}, 'หลุดผิดปกติ').detail).toBe('ไม่มีการออก');
  });

  it('uses the incident thresholds of the Worker for 5xx, jitter and disconnects', () => {
    expect(metric({ http: 100, http5xx: 1 }, 'ตอบผิดพลาด (5xx)').level).toBe('ok');
    expect(metric({ http: 100, http5xx: 2 }, 'ตอบผิดพลาด (5xx)')).toMatchObject({
      level: 'warn',
      value: '2.0%',
      detail: '2 จาก 100 ตัวอย่าง',
    });
    expect(metric({ http: 100, http5xx: 6 }, 'ตอบผิดพลาด (5xx)').level).toBe('bad');
    // Too few samples to judge: shown, but never raised.
    expect(metric({ http: 19, http5xx: 19 }, 'ตอบผิดพลาด (5xx)').level).toBe('info');
    expect(metric({ voice: 10, jitterHigh: 3 }, 'Jitter เกิน 30 ms').level).toBe('warn');
    expect(metric({ voice: 10, jitterHigh: 2 }, 'Jitter เกิน 30 ms').level).toBe('ok');
    expect(metric({ leave: 10, abnormal: 3 }, 'หลุดผิดปกติ').level).toBe('warn');
  });

  it('judges averages against the reading guides', () => {
    expect(metric({ http: 2, httpMs: 400 }, 'เวลาตอบเฉลี่ย')).toMatchObject({ value: '200 ms', level: 'ok' });
    expect(metric({ http: 1, httpMs: 600 }, 'เวลาตอบเฉลี่ย').level).toBe('warn');
    expect(metric({ http: 1, httpMs: 1200 }, 'เวลาตอบเฉลี่ย').level).toBe('bad');
    expect(metric({ rtt: 1, rttMs: 320 }, 'RTT เฉลี่ย').level).toBe('warn');
    expect(metric({ ready: 1, readyMs: 9000 }, 'เวลารอเข้าบ้านเฉลี่ย')).toMatchObject({
      value: '9.0 วินาที',
      level: 'bad',
    });
    expect(metric({ loss: 2, lossBps: 120 }, 'แพ็กเก็ตหายสะสม')).toMatchObject({ value: '0.60%', level: 'ok' });
    expect(metric({ loss: 1, lossBps: 250 }, 'แพ็กเก็ตหายสะสม').level).toBe('warn');
    expect(metric({ loss: 1, lossBps: 600 }, 'แพ็กเก็ตหายสะสม').level).toBe('bad');
    expect(metric({ full: 2 }, 'ถูกปฏิเสธเพราะบ้านเต็ม').level).toBe('warn');
    expect(metric({ http: 21 }, 'คำขอโดยประมาณ')).toMatchObject({ value: '≈ 210', level: 'info' });
    expect(metric({ mesh: 3, sfu: 1 }, 'เส้นทางเสียง').value).toBe('Mesh 3 · SFU 1');
  });
});

describe('findings', () => {
  it('reports a healthy system as ok with nothing to show', () => {
    const list = findings({ data: overview(), live: live(), health: 'abc' }, NOW);
    expect(list).toEqual([]);
    expect(overall(list)).toBe('ok');
  });

  it('lists every problem with its section, most serious first', () => {
    const list = findings(
      {
        data: overview({
          houses: [
            {
              id: 'a',
              name: 'A',
              online: 50,
              onlineUsers: 40,
              members: 60,
              daily: 3,
              banned: 0,
              created: 0,
              active: 0,
              storageBytes: 0,
            },
            {
              id: 'b',
              name: 'B',
              online: 0,
              onlineUsers: 0,
              members: 2,
              daily: 0,
              banned: 0,
              created: 0,
              active: 0,
              storageBytes: 0,
            },
          ],
          unavailable: ['zzzzzzzzzz'],
          flags: { newHouses: false, musicSearch: true, reports: true },
          musicUnits: 8600,
          queue: [{ category: 'bug', count: 2, oldest: NOW - 2 * 86_400_000 }],
          operations: {
            incidents: [
              { at: NOW, state: 'open', failures: { n: 3, total: 30 } },
              { at: NOW - 1, state: 'resolved', full: 1 },
            ],
            changes: [],
          },
        }),
        live: live({ http: 100, http5xx: 9 }, { sampled: 40, known: 41 }),
        health: null,
      },
      NOW,
    );
    expect(list.map((f) => [f.level, f.section])).toEqual([
      ['bad', 'system'],
      ['bad', 'quality'],
      ['bad', 'incidents'],
      ['bad', 'system'],
      ['warn', 'overview'],
      ['warn', 'houses'],
      ['warn', 'houses'],
      ['warn', 'system'],
      ['warn', 'system'],
    ]);
    expect(list.map((f) => f.text)).toContain('API · ตอบผิดพลาด (5xx) 9.0%');
    expect(list.map((f) => f.text)).toContain('เหตุผิดปกติรอตรวจ 1 เหตุใน 24 ชั่วโมง');
    expect(list.map((f) => f.text)).toContain('พักฟีเจอร์ชั่วคราว: สร้างบ้านใหม่');
    expect(list.map((f) => f.text)).toContain('เรื่องแจ้งเข้ามารอตรวจ 2 เรื่อง เก่าสุด 2 วันที่แล้ว');
    expect(overall(list)).toBe('bad');
  });

  it('keeps fresh reports informational and open incidents without failures a warning', () => {
    const list = findings(
      {
        data: overview({
          musicUnits: 7200,
          queue: [{ category: 'privacy', count: 1, oldest: NOW - 60_000 }],
          operations: { incidents: [{ at: NOW, state: 'open', jitter: { n: 5, total: 10 } }], changes: [] },
        }),
        live: null,
        health: 'abc',
      },
      NOW,
    );
    expect(list.map((f) => f.level)).toEqual(['warn', 'warn', 'warn', 'info']);
    expect(list[0]!.text).toBe('อ่านข้อมูลสดไม่ได้ ตัวเลขขณะนี้อาจไม่ครบ');
    expect(overall(list)).toBe('warn');
    expect(overall(list.filter((f) => f.level === 'info'))).toBe('ok');
  });
});

describe('environment and series', () => {
  it('names where the page runs', () => {
    expect(environment('tangwong.biggo-analytics.dev')).toEqual({ kind: 'prod', label: 'Production' });
    expect(environment('pr-26-tangwong.example.workers.dev').label).toBe('Preview #26');
    expect(environment('127.0.0.1:8787').kind).toBe('local');
    expect(environment('localhost').kind).toBe('local');
    expect(environment('tangwong.example.workers.dev')).toEqual({
      kind: 'other',
      label: 'tangwong.example.workers.dev',
    });
  });

  it('keeps empty slots apart from zero', () => {
    const data: MonitorAnalytics = {
      from: 0,
      until: 3 * 3_600_000,
      step: 3_600_000,
      counts: {},
      versions: [],
      bins: [
        { at: 0, counts: { join: 4 } },
        { at: 2 * 3_600_000, counts: { http: 1 } },
      ],
    };
    expect(series(data, 'join')).toEqual([
      { at: 0, value: 4 },
      { at: 3_600_000, value: undefined },
      { at: 2 * 3_600_000, value: 0 },
    ]);
  });
});
