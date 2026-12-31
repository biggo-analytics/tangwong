import type { MonitorAnalytics, MonitorIncident, MonitorLive, MonitorOverview } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import {
  ago,
  axisTop,
  bytes,
  capacity,
  daily,
  duration,
  environment,
  findings,
  gameMeasure,
  incidentSlots,
  MEASURES,
  mailHealth,
  nice,
  overall,
  percent,
  quality,
  scaleTop,
  series,
  show,
  slot,
  stackDays,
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

  it('separates missing voice paths from packet loss and counts only sampled paths', () => {
    const label = 'สายเสียงที่รับไม่ได้';
    const counts = { voiceExpected: 20, voiceMissing: 1 };
    expect(metric({ voice: 8, loss: 8 }, label)).toMatchObject({ value: '—', level: 'none' });
    expect(metric({ voiceExpected: 10 }, label)).toMatchObject({ value: '0.0%', level: 'ok' });
    expect(metric({ voiceExpected: 4, voiceMissing: 4 }, label)).toMatchObject({ value: '100%', level: 'info' });
    expect(metric(counts, label)).toMatchObject({ value: '5.0%', detail: '1 จาก 20 ตัวอย่าง', level: 'warn' });
    expect(metric(counts, 'แพ็กเก็ตหายสะสม').level).toBe('none');
    const coverage = measure('voiceMissingRate');
    expect(coverage.of({ voice: 9 })).toBeUndefined();
    expect(coverage.of({ voiceExpected: 9 })).toBe(0);
    expect(coverage.of(counts)).toBe(0.05);
    expect(findings({ data: overview(), live: live(counts), health: 'abc' }, NOW)).toEqual([
      { section: 'quality', level: 'warn', text: 'เสียงและวิดีโอ · สายเสียงที่รับไม่ได้ 5.0%' },
    ]);
  });

  it('weights elapsed interruptions by the number of timed missing voices only', () => {
    const label = 'เวลาที่ขาดเสียงเฉลี่ย';
    const counts = { voiceExpected: 15, voiceMissing: 6, voiceMissingTimed: 3, voiceMissingMs: 4800 };
    const elapsed = measure('voiceMissingMs');
    expect(metric(counts, label)).toMatchObject({ value: '1.6 วินาที', level: 'info', detail: '3 ตัวอย่าง' });
    expect(elapsed.of(counts)).toBe(1600);
    expect(elapsed.of({ voiceMissingTimed: 1 })).toBe(0);
    expect(show(elapsed, 86_400_000)).toBe('24 ชม.');
    expect(metric({ voiceMissing: 2 }, label)).toMatchObject({ value: '—', level: 'none' });
    expect(elapsed.of({ voiceMissing: 2 })).toBeUndefined();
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

  it('watches the mail service only where it is on', () => {
    const mail = { on: true, sent: 10, failed: 0, most: 300, waiting: 0, people: 3, paused: null, trouble: null };
    const seen = (over: Partial<typeof mail> | null | undefined) =>
      findings({ data: overview({ mail: over && { ...mail, ...over } }), live: live(), health: 'abc' }, NOW).map(
        (f) => [f.level, f.section, f.text],
      );
    for (const quiet of [undefined, null, {}, { on: false, sent: 300 }]) expect(seen(quiet)).toEqual([]);
    expect(seen({ sent: 250 })).toEqual([['warn', 'system', 'อีเมลแจ้งเตือน: ใช้โควตาวันนี้แล้ว 83%']]);
    expect(seen({ sent: 290 })[0]![0]).toBe('bad');
    expect(
      seen({ paused: (NOW + 60_000) as never, trouble: { at: NOW, code: 'E_SENDER_NOT_VERIFIED' } as never }),
    ).toEqual([['bad', 'system', 'อีเมลแจ้งเตือน: หยุดส่งชั่วคราว E_SENDER_NOT_VERIFIED']]);
    expect(mailHealth(undefined)).toMatchObject({ level: 'none', share: 0 });
    expect(mailHealth({ ...mail, most: 0 })).toMatchObject({ level: 'ok', share: 0 });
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
    expect(series(data, measure('join'))).toEqual([
      { at: 0, value: 4 },
      { at: 3_600_000, value: undefined },
      { at: 2 * 3_600_000, value: 0 },
    ]);
    // A rate has no value in a slot without samples, even when other counters were recorded there.
    expect(series(data, measure('errorRate')).map((p) => p.value)).toEqual([undefined, undefined, 0]);
  });
});

const measure = (key: string) => MEASURES.find((m) => m.key === key)!;
describe('measures', () => {
  it('turns every stored counter into a value per slot, weighted by its samples', () => {
    const c = {
      join: 5,
      leave: 10,
      abnormal: 3,
      http: 50,
      httpMs: 10_000,
      http5xx: 1,
      httpSlow: 5,
      voice: 4,
      jitterMs: 100,
      jitterHigh: 1,
      rtt: 2,
      rttMs: 300,
      loss: 2,
      lossBps: 300,
      sfu: 1,
      mesh: 3,
      ready: 2,
      readyMs: 3000,
      'game.xo': 2,
      'game.hos': 3,
    };
    const values = Object.fromEntries(MEASURES.map((m) => [m.key, m.of(c)]));
    expect(values).toMatchObject({
      join: 5,
      abnormalRate: 0.3,
      httpMs: 200,
      errorRate: 0.02,
      slowRate: 0.1,
      jitterMs: 25,
      jitterRate: 0.25,
      rttMs: 150,
      loss: 1.5,
      sfuShare: 0.25,
      readyMs: 1500,
      games: 5,
      post: 0,
    });
    for (const key of ['abnormalRate', 'httpMs', 'errorRate', 'jitterRate', 'rttMs', 'loss', 'sfuShare', 'readyMs'])
      expect(measure(key).of({}), key).toBeUndefined();
    expect(new Set(MEASURES.map((m) => m.key)).size).toBe(MEASURES.length);
    expect(gameMeasure('game.xo', 'โอเอ็กซ์')).toMatchObject({ group: 'เกมโต๊ะ', unit: 'count', label: 'โอเอ็กซ์' });
    expect(gameMeasure('game.xo', 'โอเอ็กซ์').of(c)).toBe(2);
  });

  it('links every judged quality value to a measure the trends chart can draw', () => {
    const keys = quality({}).flatMap((g) => g.metrics.map((m) => m.key));
    expect(keys.every((k) => MEASURES.some((m) => m.key === k))).toBe(true);
  });

  it('formats values by unit and keeps guides under the axis top', () => {
    expect(show(measure('join'), 1234)).toBe('1,234');
    expect(show(measure('httpMs'), 1450)).toBe('1.5 วินาที');
    expect(show(measure('errorRate'), 0.012)).toBe('1.2%');
    expect(show(measure('loss'), 1.5)).toBe('1.50%');
    expect(show(measure('micSec'), 5400)).toBe('1 ชม. 30 นาที');
    expect(show(measure('netSfu'), 2_500_000)).toBe('2.5 MB');
    expect(show(measure('join'), undefined)).toBe('ไม่มีข้อมูล');
    expect([0, -1, 0.0125, 0.03, 3, 37.5, 625].map(nice)).toEqual([1, 1, 0.02, 0.04, 4, 40, 800]);
    expect(scaleTop([3, undefined, 5])).toBe(6);
    expect(scaleTop([0.001], measure('errorRate'))).toBe(0.02);
    expect(scaleTop([0.9], measure('abnormalRate'))).toBe(1);
    expect(scaleTop([undefined], measure('sfuShare'))).toBe(1);
    expect(scaleTop([120], measure('httpMs'))).toBe(800);
    expect(scaleTop([1200], measure('httpMs'))).toBe(2000);
  });
});

describe('days and slots', () => {
  const DAY = 86_400_000;
  // 15 Dec 2026 10:00 in Bangkok is 03:00 UTC.
  const now = Date.UTC(2026, 11, 15, 3);
  const today = Date.UTC(2026, 11, 14, 17);

  it('starts Thai days at midnight in Bangkok and six-hour slots at 00, 06, 12 and 18', () => {
    expect(slot(now)).toBe(today);
    expect(slot(today)).toBe(today);
    expect(slot(today - 1)).toBe(today - DAY);
    expect(slot(now, 6 * 3_600_000)).toBe(today + 6 * 3_600_000);
  });

  it('counts new items per day and the running total back from what exists now', () => {
    const rows = [
      { day: today, count: 2 },
      { day: today - 2 * DAY, count: 1 },
      { day: today - 40 * DAY, count: 4 },
    ];
    expect(daily(rows, 3, now, 10)).toEqual([
      { at: today - 2 * DAY, value: 1, total: 8 },
      { at: today - DAY, value: 0, total: 8 },
      { at: today, value: 2, total: 10 },
    ]);
    // Without a known total, the kept rows are the total.
    expect(daily(rows, 1, now)).toEqual([{ at: today, value: 2, total: 7 }]);
    expect(daily(rows, 1, now, null)[0]?.total).toBe(7);
  });

  it('stacks days by key with the largest key first and ignores days before the window', () => {
    const { keys, points } = stackDays(
      [
        { day: today, key: 'bug', count: 1 },
        { day: today, key: 'abuse', count: 2 },
        { day: today - DAY, key: 'bug', count: 2 },
        { day: today - 9 * DAY, key: 'privacy', count: 5 },
      ],
      2,
      now,
    );
    expect(keys).toEqual(['bug', 'abuse']);
    expect(points).toEqual([
      { at: today - DAY, value: 2, parts: [2, 0] },
      { at: today, value: 3, parts: [1, 2] },
    ]);
    expect(stackDays([], 1, now)).toEqual({ keys: [], points: [{ at: today, value: 0, parts: [] }] });
  });

  it('counts incidents per slot by state', () => {
    const H = 3_600_000;
    const list: MonitorIncident[] = [
      { at: now - 5 * 60_000, state: 'open', full: 1 },
      { at: now - 10 * 60_000, state: 'resolved', full: 1 },
      { at: now - 2 * H, state: 'acknowledged', full: 1 },
      { at: now - 30 * H, state: 'open', full: 1 },
    ];
    const slots = incidentSlots(list, now, H, 3);
    expect(slots.map((s) => [s.at, s.value, s.parts])).toEqual([
      [now - 2 * H, 1, [0, 1, 0]],
      [now - H, 2, [1, 0, 1]],
      [now, 0, [0, 0, 0]],
    ]);
    expect(incidentSlots(list, now + 1, H, 1)[0]).toMatchObject({ value: 0 });
    expect(incidentSlots(list, now - 1, H, 1)[0]).toMatchObject({ value: 2, parts: [1, 0, 1] });
  });
});
