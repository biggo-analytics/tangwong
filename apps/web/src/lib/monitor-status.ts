import type { MonitorAnalytics, MonitorLive, MonitorOverview } from '@tangwong/protocol';

/**
 * Status rules for the admin monitor (ADR 0027). Pure, so the page and its tests agree on every threshold.
 * Rules the Worker also uses to open an incident (monitor-operations.ts) keep the same numbers here: 5xx above 1% of at
 * least 20 API samples, over 20% of at least 10 voice samples with jitter above 30 ms, and abnormal disconnects above
 * 20% of at least 10 departures. The other limits are guidance for people reading the page and never act on their own.
 */
export type Level = 'ok' | 'warn' | 'bad' | 'info' | 'none';
export type Counts = MonitorLive['counts'];
export type Section = 'overview' | 'quality' | 'incidents' | 'trends' | 'houses' | 'system';

export interface Metric {
  label: string;
  value: string;
  level: Level;
  detail?: string;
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
  ms < 1000 ? `${num(ms)} ms` : `${(Math.round(ms / 100) / 10).toFixed(1)} วินาที`;
export const bytes = (n: number) =>
  n < 1048576 ? `${num(Math.ceil(n / 1024))} KiB` : `${(n / 1048576).toFixed(n < 104857600 ? 2 : 0)} MiB`;

/** Coarse Thai relative time for "last updated" and "oldest" labels. */
export function ago(at: number, now: number) {
  const s = Math.max(0, now - at) / 1000;
  if (s < 60) return 'เมื่อสักครู่';
  if (s < 3600) return `${Math.floor(s / 60)} นาทีที่แล้ว`;
  if (s < 86400) return `${Math.floor(s / 3600)} ชั่วโมงที่แล้ว`;
  return `${Math.floor(s / 86400)} วันที่แล้ว`;
}

function rate(label: string, n = 0, total = 0, least: number, warn: number, bad = Infinity, unit = 'ตัวอย่าง'): Metric {
  if (!total) return { label, value: '—', level: 'none', detail: `ไม่มี${unit}` };
  const r = n / total;
  const level = total < least ? 'info' : r > bad ? 'bad' : r > warn ? 'warn' : 'ok';
  return { label, value: percent(r), level, detail: `${num(n)} จาก ${num(total)} ${unit}` };
}

function timing(label: string, sum = 0, samples = 0, warn: number, bad: number): Metric {
  if (!samples) return { label, value: '—', level: 'none', detail: 'ไม่มีตัวอย่าง' };
  const mean = sum / samples;
  return {
    label,
    value: duration(mean),
    level: mean >= bad ? 'bad' : mean >= warn ? 'warn' : 'ok',
    detail: `${num(samples)} ตัวอย่าง`,
  };
}

const info = (label: string, value: string, detail?: string): Metric => ({ label, value, level: 'info', detail });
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
      info('เข้าบ้านสำเร็จ', `${num(c.join ?? 0)} ครั้ง`),
      { label: 'ถูกปฏิเสธเพราะบ้านเต็ม', value: `${num(full)} ครั้ง`, level: full ? 'warn' : 'ok' },
      rate('หลุดผิดปกติ', c.abnormal, c.leave, 10, 0.2, undefined, 'การออก'),
      timing('เวลารอเข้าบ้านเฉลี่ย', c.readyMs, c.ready, 3000, 8000),
      info('เชื่อมต่อใหม่อัตโนมัติ', `${num(c.reconnect ?? 0)} ครั้ง`),
    ]),
    group('API', [
      timing('เวลาตอบเฉลี่ย', c.httpMs, c.http, 500, 1000),
      rate('ตอบผิดพลาด (5xx)', c.http5xx, c.http, 20, 0.01, 0.05),
      rate('ช้ากว่า 1 วินาที', c.httpSlow, c.http, 20, 0.05, 0.2),
      info('คำขอโดยประมาณ', `≈ ${num((c.http ?? 0) * 10)}`, 'สุ่มเก็บ 10% ของคำขอที่มีเซสชัน'),
    ]),
    group('เสียงและวิดีโอ', [
      timing('Jitter เฉลี่ย', c.jitterMs, c.voice, 30, 60),
      rate('Jitter เกิน 30 ms', c.jitterHigh, c.voice, 10, 0.2),
      timing('RTT เฉลี่ย', c.rttMs, c.rtt, 300, 600),
      loss === undefined
        ? { label: 'แพ็กเก็ตหายสะสม', value: '—', level: 'none', detail: 'ไม่มีตัวอย่าง' }
        : {
            label: 'แพ็กเก็ตหายสะสม',
            value: `${loss.toFixed(2)}%`,
            level: loss >= 5 ? 'bad' : loss >= 2 ? 'warn' : 'ok',
            detail: `${num(c.loss ?? 0)} ตัวอย่าง`,
          },
      info('เส้นทางเสียง', `Mesh ${num(c.mesh ?? 0)} · SFU ${num(c.sfu ?? 0)}`, 'ตัวอย่างจากฝั่งผู้ฟัง'),
    ]),
  ];
}

/** How full one house is, from its connections and the per-house limit. */
export function capacity(online: number, limit: number): { level: Level; text: string } {
  if (online >= limit) return { level: 'bad', text: 'เต็ม' };
  if (online >= limit * 0.9) return { level: 'warn', text: 'ใกล้เต็ม' };
  return online ? { level: 'ok', text: 'มีที่ว่าง' } : { level: 'info', text: 'ว่าง' };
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

export type TrendKey = 'join' | 'abnormal' | 'http' | 'http5xx';
/** One value per time slot. A slot with no recorded counters is `undefined`, never zero. */
export function series(data: MonitorAnalytics, key: TrendKey) {
  const bins = new Map(data.bins.map((b) => [b.at, b.counts]));
  const slots = Math.round((data.until - data.from) / data.step);
  return Array.from({ length: slots }, (_, i) => {
    const at = data.from + i * data.step;
    const counts = bins.get(at);
    return { at, value: counts ? (counts[key] ?? 0) : undefined };
  });
}

/** A round, even axis top at or above the largest count, so the middle gridline is a whole number too. */
export function axisTop(max: number) {
  if (max <= 2) return 2;
  const p = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 4, 6, 8, 10].map((f) => f * p).find((t) => t >= max)!;
}
