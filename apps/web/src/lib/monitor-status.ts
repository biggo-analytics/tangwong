import type {
  MonitorAnalytics,
  MonitorCloud,
  MonitorDay,
  MonitorIncident,
  MonitorLive,
  MonitorOverview,
} from '@tangwong/protocol';

/**
 * Status rules for the admin monitor (ADR 0027). Pure, so the page and its tests agree on every threshold.
 * Rules the Worker also uses to open an incident (monitor-operations.ts) keep the same numbers here: 5xx above 1% of at
 * least 20 API samples, over 20% of at least 10 voice samples with jitter above 30 ms, and abnormal disconnects above
 * 20% of at least 10 departures. The other limits are guidance for people reading the page and never act on their own.
 */
export type Level = 'ok' | 'warn' | 'bad' | 'info' | 'none';
export type Counts = MonitorLive['counts'];
export type Section = 'overview' | 'quality' | 'incidents' | 'trends' | 'people' | 'houses' | 'system' | 'reports';

export interface Metric {
  label: string;
  value: string;
  level: Level;
  detail?: string;
  /** The measure that charts this value over time (see `MEASURES`). */
  key?: string;
}
export interface Group {
  title: string;
  level: Level;
  metrics: Metric[];
}
export interface Finding {
  level: Level;
  text: string;
  section: Section;
}

export const featureNames = { newHouses: 'สร้างบ้านใหม่', musicSearch: 'ค้นหาเพลง', reports: 'รับแจ้งปัญหา' };
export const levelNames: Record<Level, string> = {
  ok: 'ปกติ',
  warn: 'เฝ้าระวัง',
  bad: 'ผิดปกติ',
  info: 'ข้อมูล',
  none: 'ไม่มีข้อมูล',
};
export const verdicts = {
  ok: 'ระบบทำงานปกติ',
  warn: 'มีจุดที่ควรเฝ้าระวัง',
  bad: 'พบปัญหาที่ต้องตรวจสอบ',
} as const;

const rank: Record<Level, number> = { none: 0, info: 0, ok: 1, warn: 2, bad: 3 };
/** The most serious level. `info` and `none` never raise it, so a group with no judged samples stays `none`. */
export const worst = (levels: Level[], start: Level = 'none'): Level =>
  levels.reduce((a, b) => (rank[b] > rank[a] ? b : a), start);

const integer = new Intl.NumberFormat('en-US');
export const num = (n: number) => integer.format(Math.round(n));
export const percent = (r: number) => `${(r * 100).toFixed(r < 0.1 ? 1 : 0)}%`;
export const duration = (ms: number) =>
  ms >= 60_000 ? hm(ms / 1000) : ms < 1000 ? `${num(ms)} ms` : `${(Math.round(ms / 100) / 10).toFixed(1)} วินาที`;
export const bytes = (n: number) =>
  n < 1048576 ? `${num(Math.ceil(n / 1024))} KiB` : `${(n / 1048576).toFixed(n < 104857600 ? 2 : 0)} MiB`;

/** Seconds as Thai hours and minutes. */
export function hm(sec: number) {
  if (sec < 60) return `${num(sec)} วินาที`;
  const minutes = Math.round(sec / 60);
  if (minutes < 60) return `${minutes} นาที`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${num(h)} ชม. ${m} นาที` : `${num(h)} ชม.`;
}

/** Bytes in the largest unit that keeps the number small. */
export function size(n: number) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let v = n;
  let i = 0;
  while (v >= 1000 && i < units.length - 1) {
    v /= 1000;
    i++;
  }
  return `${i === 0 || v >= 10 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

/** Coarse Thai relative time for "last updated" and "oldest" labels. */
export function ago(at: number, now: number) {
  const s = Math.max(0, now - at) / 1000;
  if (s < 60) return 'เมื่อสักครู่';
  if (s < 3600) return `${Math.floor(s / 60)} นาทีที่แล้ว`;
  if (s < 86400) return `${Math.floor(s / 3600)} ชั่วโมงที่แล้ว`;
  return `${Math.floor(s / 86400)} วันที่แล้ว`;
}

function rate(
  key: string,
  label: string,
  n = 0,
  total = 0,
  least: number,
  warn: number,
  bad = Infinity,
  unit = 'ตัวอย่าง',
): Metric {
  if (!total) return { key, label, value: '—', level: 'none', detail: `ไม่มี${unit}` };
  const r = n / total;
  const level = total < least ? 'info' : r > bad ? 'bad' : r > warn ? 'warn' : 'ok';
  return { key, label, value: percent(r), level, detail: `${num(n)} จาก ${num(total)} ${unit}` };
}

function timing(key: string, label: string, sum = 0, samples = 0, warn?: number, bad = Infinity): Metric {
  if (!samples) return { key, label, value: '—', level: 'none', detail: 'ไม่มีตัวอย่าง' };
  const mean = sum / samples;
  return {
    key,
    label,
    value: duration(mean),
    level: warn === undefined ? 'info' : mean >= bad ? 'bad' : mean >= warn ? 'warn' : 'ok',
    detail: `${num(samples)} ตัวอย่าง`,
  };
}

const info = (key: string, label: string, value: string, detail?: string): Metric => ({
  key,
  label,
  value,
  level: 'info',
  detail,
});
const group = (title: string, metrics: Metric[]): Group => ({
  title,
  metrics,
  level: worst(metrics.map((m) => m.level)),
});

/** Five-minute (or longer) counters as three groups: entering a house, the API, and calls. */
export function quality(c: Counts): Group[] {
  const full = c.full ?? 0;
  const loss = c.loss ? (c.lossBps ?? 0) / c.loss / 100 : undefined;
  return [
    group('การเข้าบ้าน', [
      info('join', 'เข้าบ้านสำเร็จ', `${num(c.join ?? 0)} ครั้ง`),
      { key: 'full', label: 'ถูกปฏิเสธเพราะบ้านเต็ม', value: `${num(full)} ครั้ง`, level: full ? 'warn' : 'ok' },
      rate('abnormalRate', 'หลุดผิดปกติ', c.abnormal, c.leave, 10, 0.2, undefined, 'การออก'),
      timing('readyMs', 'เวลารอเข้าบ้านเฉลี่ย', c.readyMs, c.ready, 3000, 8000),
      info('reconnect', 'เชื่อมต่อใหม่อัตโนมัติ', `${num(c.reconnect ?? 0)} ครั้ง`),
    ]),
    group('API', [
      timing('httpMs', 'เวลาตอบเฉลี่ย', c.httpMs, c.http, 500, 1000),
      rate('errorRate', 'ตอบผิดพลาด (5xx)', c.http5xx, c.http, 20, 0.01, 0.05),
      rate('slowRate', 'ช้ากว่า 1 วินาที', c.httpSlow, c.http, 20, 0.05, 0.2),
      info('http', 'คำขอโดยประมาณ', `≈ ${num((c.http ?? 0) * 10)}`, 'สุ่มเก็บ 10% ของคำขอที่มีเซสชัน'),
    ]),
    group('เสียงและวิดีโอ', [
      rate('voiceMissingRate', 'สายเสียงที่รับไม่ได้', c.voiceMissing, c.voiceExpected, 10, 0),
      timing('voiceMissingMs', 'เวลาที่ขาดเสียงเฉลี่ย', c.voiceMissingMs, c.voiceMissingTimed),
      timing('jitterMs', 'Jitter เฉลี่ย', c.jitterMs, c.voice, 30, 60),
      rate('jitterRate', 'Jitter เกิน 30 ms', c.jitterHigh, c.voice, 10, 0.2),
      timing('rttMs', 'RTT เฉลี่ย', c.rttMs, c.rtt, 300, 600),
      loss === undefined
        ? { key: 'loss', label: 'แพ็กเก็ตหายสะสม', value: '—', level: 'none', detail: 'ไม่มีตัวอย่าง' }
        : {
            key: 'loss',
            label: 'แพ็กเก็ตหายสะสม',
            value: `${loss.toFixed(2)}%`,
            level: loss >= 5 ? 'bad' : loss >= 2 ? 'warn' : 'ok',
            detail: `${num(c.loss ?? 0)} ตัวอย่าง`,
          },
      info('sfuShare', 'เส้นทางเสียง', `Mesh ${num(c.mesh ?? 0)} · SFU ${num(c.sfu ?? 0)}`, 'ตัวอย่างจากฝั่งผู้ฟัง'),
    ]),
  ];
}

/** How full one house is, from its connections and the per-house limit. */
export function capacity(online: number, limit: number): { level: Level; text: string } {
  if (online >= limit) return { level: 'bad', text: 'เต็ม' };
  if (online >= limit * 0.9) return { level: 'warn', text: 'ใกล้เต็ม' };
  return online ? { level: 'ok', text: 'มีที่ว่าง' } : { level: 'info', text: 'ว่าง' };
}

/** Whether notices by e-mail go out, and how much of the day's limit is used. */
export function mailHealth(mail: MonitorOverview['mail']): { level: Level; text: string; share: number } {
  if (!mail) return { level: 'none', text: 'อ่านไม่ได้', share: 0 };
  if (!mail.on) return { level: 'info', text: 'ยังไม่เปิดใช้', share: 0 };
  const share = mail.most ? mail.sent / mail.most : 0;
  if (mail.paused) return { level: 'bad', text: `หยุดส่งชั่วคราว ${mail.trouble?.code ?? ''}`.trim(), share };
  if (share >= 0.8) return { level: share >= 0.95 ? 'bad' : 'warn', text: `ใช้โควตาวันนี้แล้ว ${percent(share)}`, share };
  return { level: 'ok', text: 'ส่งได้', share };
}

export interface Snapshot {
  data: MonitorOverview;
  live: MonitorLive | null;
  health: string | null;
}

/** Everything worth a look on one screen, most serious first. Page-scoped facts say so. */
export function findings({ data, live, health }: Snapshot, now: number): Finding[] {
  const out: Finding[] = [];
  const add = (level: Level, text: string, section: Section) => out.push({ level, text, section });
  if (health === null) add('bad', 'ตรวจ /api/health ไม่สำเร็จ', 'system');
  if (!live) add('warn', 'อ่านข้อมูลสดไม่ได้ ตัวเลขขณะนี้อาจไม่ครบ', 'overview');
  else {
    if (live.sampled < live.known)
      add('warn', `อ่านบ้านที่ออนไลน์ได้ ${live.sampled} จาก ${live.known} หลัง ยอดสดเป็นจำนวนขั้นต่ำ`, 'overview');
    for (const g of quality(live.counts))
      for (const m of g.metrics)
        if (m.level === 'warn' || m.level === 'bad') add(m.level, `${g.title} · ${m.label} ${m.value}`, 'quality');
  }
  const open = data.operations.incidents.filter((i) => i.state === 'open');
  if (open.length)
    add(open.some((i) => i.failures) ? 'bad' : 'warn', `เหตุผิดปกติรอตรวจ ${open.length} เหตุใน 24 ชั่วโมง`, 'incidents');
  if (data.unavailable.length) add('warn', `อ่านข้อมูลบ้านไม่ได้ ${data.unavailable.length} หลังในหน้านี้`, 'houses');
  const crowded = data.houses.filter((h) => capacity(h.online, data.capacity).level !== 'ok' && h.online).length;
  if (crowded) add('warn', `บ้านเต็มหรือใกล้เต็ม ${crowded} หลังในหน้านี้`, 'houses');
  const paused = (Object.keys(featureNames) as Array<keyof typeof featureNames>).filter((k) => !data.flags[k]);
  if (paused.length) add('warn', `พักฟีเจอร์ชั่วคราว: ${paused.map((k) => featureNames[k]).join(', ')}`, 'system');
  const share = data.musicLimit ? data.musicUnits / data.musicLimit : 0;
  if (share >= 0.8) add(share >= 0.95 ? 'bad' : 'warn', `ใช้โควตาค้นเพลงวันนี้แล้ว ${percent(share)}`, 'system');
  const mail = mailHealth(data.mail);
  if (mail.level === 'warn' || mail.level === 'bad') add(mail.level, `อีเมลแจ้งเตือน: ${mail.text}`, 'system');
  const pending = data.queue.reduce((n, r) => n + r.count, 0);
  if (pending) {
    const oldest = Math.min(...data.queue.map((r) => r.oldest));
    const text = `เรื่องแจ้งเข้ามารอตรวจ ${pending} เรื่อง เก่าสุด ${ago(oldest, now)}`;
    add(now - oldest > 86400000 ? 'warn' : 'info', text, 'system');
  }
  return out.sort((a, b) => rank[b.level] - rank[a.level]);
}

/** `ok` unless a finding is a warning or worse; informational findings never raise it. */
export const overall = (list: Finding[]): 'ok' | 'warn' | 'bad' =>
  worst(
    list.map((f) => f.level),
    'ok',
  ) as 'ok' | 'warn' | 'bad';

export function environment(host: string): { kind: 'prod' | 'preview' | 'local' | 'other'; label: string } {
  if (host === 'tangwong.biggo-analytics.dev') return { kind: 'prod', label: 'Production' };
  const pr = /^pr-(\d+)-/.exec(host);
  if (pr) return { kind: 'preview', label: `Preview #${pr[1]}` };
  if (/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host)) return { kind: 'local', label: 'เครื่องทดสอบ' };
  return { kind: 'other', label: host };
}

/**
 * One chartable value per time slot from the stored counters. Counts are totals; `ms` and `rate` are weighted over the
 * samples in the slot, so a slot with no samples has no value. `warn` is the reading guide drawn on the chart.
 */
export interface Measure {
  key: string;
  label: string;
  group: string;
  unit: 'count' | 'ms' | 'rate' | 'loss' | 'sec' | 'bytes';
  of: (c: Counts) => number | undefined;
  warn?: number;
  note?: string;
}
const read = (c: Counts, k: string) => (c as Record<string, number | undefined>)[k] ?? 0;
const tally = (key: string, label: string, group: string, note?: string): Measure => ({
  key,
  label,
  group,
  unit: 'count',
  of: (c) => read(c, key),
  note,
});
const mean = (key: string, label: string, group: string, n: string, warn?: number): Measure => ({
  key,
  label,
  group,
  unit: 'ms',
  of: (c) => (read(c, n) ? read(c, key) / read(c, n) : undefined),
  warn,
});
const ratio = (key: string, label: string, group: string, part: string, whole: string, warn?: number): Measure => ({
  key,
  label,
  group,
  unit: 'rate',
  of: (c) => (read(c, whole) ? read(c, part) / read(c, whole) : undefined),
  warn,
});
const USE = 'การใช้งาน';
const JOIN = 'การเข้าบ้าน';
const VOICE = 'เสียงและวิดีโอ';
/** Every counter the Worker keeps, as the page charts it. Guides match `quality()` and the Worker's incident rules. */
export const MEASURES: Measure[] = [
  tally('join', 'เข้าบ้านสำเร็จ', JOIN),
  tally('leave', 'ออกจากบ้าน', JOIN),
  ratio('abnormalRate', 'หลุดผิดปกติ', JOIN, 'abnormal', 'leave', 0.2),
  tally('abnormal', 'หลุดผิดปกติ (ครั้ง)', JOIN),
  tally('full', 'ถูกปฏิเสธเพราะบ้านเต็ม', JOIN),
  mean('readyMs', 'เวลารอเข้าบ้านเฉลี่ย', JOIN, 'ready', 3000),
  tally('reconnect', 'เชื่อมต่อใหม่อัตโนมัติ', JOIN),
  tally('http', 'ตัวอย่าง API', 'API', 'สุ่มเก็บ 10% ของคำขอที่มีเซสชัน'),
  mean('httpMs', 'เวลาตอบเฉลี่ย', 'API', 'http', 500),
  ratio('errorRate', 'ตอบผิดพลาด (5xx)', 'API', 'http5xx', 'http', 0.01),
  tally('http5xx', 'API ตอบ 5xx (ครั้ง)', 'API'),
  ratio('slowRate', 'ช้ากว่า 1 วินาที', 'API', 'httpSlow', 'http', 0.05),
  tally('voice', 'ตัวอย่างเสียง', VOICE),
  {
    ...ratio('voiceMissingRate', 'สายเสียงที่รับไม่ได้', VOICE, 'voiceMissing', 'voiceExpected'),
    note: 'จำนวนครั้งที่รับเสียงไม่ได้ หารด้วยจำนวนครั้งที่ตรวจไมค์ที่ควรได้ยินในช่วงนั้น',
  },
  {
    ...mean('voiceMissingMs', 'เวลาที่ขาดเสียงเฉลี่ย', VOICE, 'voiceMissingTimed'),
    note: 'เวลาเฉลี่ยตั้งแต่เริ่มขาดเสียงจนถึงเวลาตรวจ นับเฉพาะสายที่ยังรับไม่ได้ สูงสุด 24 ชั่วโมงต่อสายต่อครั้ง',
  },
  mean('jitterMs', 'Jitter เฉลี่ย', VOICE, 'voice', 30),
  ratio('jitterRate', 'Jitter เกิน 30 ms', VOICE, 'jitterHigh', 'voice', 0.2),
  mean('rttMs', 'RTT เฉลี่ย', VOICE, 'rtt', 300),
  {
    key: 'loss',
    label: 'แพ็กเก็ตหายสะสม',
    group: VOICE,
    unit: 'loss',
    of: (c) => (read(c, 'loss') ? read(c, 'lossBps') / read(c, 'loss') / 100 : undefined),
    warn: 2,
  },
  {
    key: 'sfuShare',
    label: 'สัดส่วนเสียงผ่าน SFU',
    group: VOICE,
    unit: 'rate',
    of: (c) => (read(c, 'sfu') + read(c, 'mesh') ? read(c, 'sfu') / (read(c, 'sfu') + read(c, 'mesh')) : undefined),
  },
  { ...tally('micSec', 'เวลาเปิดไมค์', VOICE), unit: 'sec' },
  { ...tally('camSec', 'เวลาเปิดกล้อง', VOICE), unit: 'sec' },
  { ...tally('shareSec', 'เวลาแชร์จอ', VOICE), unit: 'sec' },
  { ...tally('netP2p', 'Traffic ส่งตรง', VOICE, 'ไบต์ขึ้นและลงที่เบราว์เซอร์รายงาน'), unit: 'bytes' },
  { ...tally('netTurn', 'Traffic ผ่าน TURN', VOICE, 'ไบต์ขึ้นและลงที่เบราว์เซอร์รายงาน'), unit: 'bytes' },
  { ...tally('netSfu', 'Traffic ผ่าน SFU', VOICE, 'ไบต์ขึ้นและลงที่เบราว์เซอร์รายงาน'), unit: 'bytes' },
  tally('post', 'ส่งแชทส่วนกลางครั้งแรก', USE, 'นับครั้งแรกต่อการเชื่อมต่อในแต่ละวัน'),
  tally('notes', 'เขียนโน้ต', USE),
  tally('music', 'เพิ่มเพลง', USE),
  tally('upload', 'แชร์ไฟล์', USE),
  {
    key: 'games',
    label: 'รอบเกมโต๊ะทั้งหมด',
    group: USE,
    unit: 'count',
    of: (c) => Object.entries(c).reduce((n, [k, v]) => (k.startsWith('game.') ? n + (v ?? 0) : n), 0),
  },
];
/** Rounds of one table game, `key` being its counter (`game.<id>`). */
export const gameMeasure = (key: string, label: string): Measure => tally(key, label, 'เกมโต๊ะ');

export function show(m: Measure, v: number | undefined) {
  if (v === undefined) return 'ไม่มีข้อมูล';
  return m.unit === 'count'
    ? num(v)
    : m.unit === 'sec'
      ? hm(v)
      : m.unit === 'bytes'
        ? size(v)
        : m.unit === 'ms'
          ? duration(v)
          : m.unit === 'rate'
            ? percent(v)
            : `${v.toFixed(2)}%`;
}

export interface Point {
  at: number;
  /** `undefined` is a slot with nothing recorded, never zero. */
  value?: number;
  /** A running total at the end of the slot, for the cumulative view. */
  total?: number;
  /** Stacked parts, in the order of the chart's legend. */
  parts?: number[];
}

/** One value per time slot. A slot with no recorded counters is `undefined`, never zero. */
export function series(data: MonitorAnalytics, m: Measure): Point[] {
  const bins = new Map(data.bins.map((b) => [b.at, b.counts]));
  const slots = Math.round((data.until - data.from) / data.step);
  return Array.from({ length: slots }, (_, i) => {
    const at = data.from + i * data.step;
    const counts = bins.get(at);
    return { at, value: counts ? m.of(counts) : undefined };
  });
}

/** A round axis top from 1, 2, 4, 6, 8 or 10 times a power of ten, at or above `max`. */
export function nice(max: number) {
  if (!(max > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 4, 6, 8, 10].map((f) => f * p).find((t) => t >= max * (1 - 1e-9))!;
}

/** A round, even axis top at or above the largest count, so the middle gridline is a whole number too. */
export const axisTop = (max: number) => (max <= 2 ? 2 : nice(max));

/** The axis top for a measure: counts stay whole, and a guide line always fits under the top. */
export function scaleTop(values: (number | undefined)[], m?: Measure) {
  const max = Math.max(0, ...values.map((v) => v ?? 0));
  if (!m || m.unit === 'count') return axisTop(max);
  const top = nice(Math.max(max, (m.warn ?? 0) * 1.25));
  return m.unit === 'rate' ? Math.min(1, top) : top;
}

const DAY = 86_400_000;
const BANGKOK = 25_200_000;
/** The start of the Thai (UTC+7) slot of `step` that holds a moment: midnight for days, 00/06/12/18 for 6 hours. */
export const slot = (ms: number, step = DAY) => Math.floor((ms + BANGKOK) / step) * step - BANGKOK;

/**
 * The last `span` Thai days up to today: new items per day and the running total at the end of each day. The total
 * counts back from `total` (what exists now) when the page knows it, so days older than the window still count.
 */
export function daily(rows: MonitorDay[], span: number, now: number, total?: number | null): Point[] {
  const today = slot(now);
  const by = new Map(rows.map((r) => [r.day, r.count]));
  let running = total ?? rows.reduce((n, r) => n + r.count, 0);
  const out: Point[] = [];
  for (let i = 0; i < span; i++) {
    const at = today - i * DAY;
    const value = by.get(at) ?? 0;
    out.push({ at, value, total: running });
    running -= value;
  }
  return out.reverse();
}

/** Days with parts by key (category, provider), keys ordered by their total in the window. */
export function stackDays(rows: { day: number; key: string; count: number }[], span: number, now: number) {
  const points = daily([], span, now);
  const first = points[0]!.at;
  const inside = rows.filter((r) => r.day >= first);
  const sums = new Map<string, number>();
  for (const r of inside) sums.set(r.key, (sums.get(r.key) ?? 0) + r.count);
  const keys = [...sums.keys()].sort((a, b) => sums.get(b)! - sums.get(a)! || a.localeCompare(b));
  for (const p of points) {
    p.parts = keys.map((k) => inside.find((r) => r.day === p.at && r.key === k)?.count ?? 0);
    p.value = p.parts.reduce((a, b) => a + b, 0);
    delete p.total;
  }
  return { keys, points };
}

export const incidentStates = ['open', 'acknowledged', 'resolved'] as const;
/** Incidents per Thai-aligned slot (an hour or six), split by state, ending with the slot that holds `now`. */
export function incidentSlots(list: MonitorIncident[], now: number, step: number, count: number): Point[] {
  const last = slot(now, step);
  return Array.from({ length: count }, (_, i) => {
    const at = last - (count - 1 - i) * step;
    const inside = list.filter((x) => x.at >= at && x.at < at + step);
    const parts = incidentStates.map((s) => inside.filter((x) => x.state === s).length);
    return { at, value: inside.length, parts };
  });
}

/** Thirty UTC days of Cloudflare's relay egress, TURN and SFU stacked; a service that could not be read is a gap. */
export function cloudDays(data: MonitorCloud, now: number): Point[] {
  const today = Math.floor(now / DAY) * DAY;
  const of = (s: MonitorCloud['turn'], at: number) => (s ? (s.days.find((d) => d.day === at)?.egress ?? 0) : undefined);
  return Array.from({ length: 30 }, (_, i) => {
    const at = today - (29 - i) * DAY;
    const parts = [of(data.turn, at), of(data.sfu, at)];
    if (parts.every((p) => p === undefined)) return { at };
    const filled = parts.map((p) => p ?? 0);
    return { at, value: filled[0]! + filled[1]!, parts: filled };
  });
}
