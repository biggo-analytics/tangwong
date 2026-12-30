import { TK_NAME_MAX, type TkAct, type TkLogEntry, type TkRule, type TkTrigger } from '@tangwong/protocol';
import { dayOf } from '@tangwong/protocol/task-logic';
import { type Board, logText, nameOf } from '../data';

/* A rule of a board in plain Thai: what sets it off, what it does, and ready-made ones for this board's own columns.
   At the end, the lines of a board's history. */

type Trig = TkTrigger;
type On = Trig['on'];
/** A rule without a place on the server yet; without a name it is called what it does. */
export type Draft = Pick<TkRule, 'trig' | 'acts'> & { name?: string };

export const WEEK = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
const WEEKDAY = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสฯ', 'ศุกร์', 'เสาร์'];
/** Stand in a sentence for a column that was deleted or is in the archive, and for a label that was deleted. */
const AWAY = '(ไม่อยู่บนบอร์ดแล้ว)';
const GONE = '(ถูกลบแล้ว)';

const list = (b: Board, id: number) => b.cols.find((c) => c.id === String(id))?.name ?? AWAY;
const label = (b: Board, id: number) => {
  const l = b.labels.find((x) => x.id === String(id));
  return l ? l.name || 'ไม่มีชื่อ' : GONE;
};
const quote = (s: string, max = 40) => `“${s.length > max ? `${s.slice(0, max - 1)}…` : s}”`;

/** "3 วัน" for minutes. */
export function span(mins: number): string {
  const m = Math.abs(mins);
  if (m % 10_080 === 0) return `${m / 10_080} สัปดาห์`;
  if (m % 1440 === 0) return `${m / 1440} วัน`;
  return m % 60 === 0 ? `${m / 60} ชั่วโมง` : `${m} นาที`;
}

function days(t: Extract<Trig, { on: 'time' }>): string {
  if (t.md) return t.md === 31 ? 'ทุกสิ้นเดือน' : `ทุกวันที่ ${t.md} ของเดือน`;
  const wd = [...new Set(t.wd)].sort((a, z) => ((a + 6) % 7) - ((z + 6) % 7));
  if (!wd.length || wd.length === 7) return 'ทุกวัน';
  if (wd.join() === '1,2,3,4,5') return 'ทุกวันจันทร์ถึงศุกร์';
  return `ทุกวัน${wd.map((d) => WEEKDAY[d]).join(' ')}`;
}

/** What sets it off: "เมื่อย้ายการ์ดเข้า กำลังทำ". */
export function whenText(b: Board, t: Trig): string {
  switch (t.on) {
    case 'button':
      return 'เมื่อกดปุ่มบนการ์ด';
    case 'board':
      return 'เมื่อกดปุ่มของบอร์ด';
    case 'add':
      return t.list ? `เมื่อมีการ์ดใหม่ใน ${list(b, t.list)}` : 'เมื่อมีการ์ดใหม่';
    case 'move':
      return t.list ? `เมื่อย้ายการ์ดเข้า ${list(b, t.list)}` : 'เมื่อย้ายการ์ดไปคอลัมน์อื่น';
    case 'done':
      return 'เมื่อติ๊กเสร็จ';
    case 'undone':
      return 'เมื่อเอาติ๊กเสร็จออก';
    case 'label':
      return `เมื่อติดป้าย ${label(b, t.label)}`;
    case 'who':
      return 'เมื่อมีคนรับผิดชอบการ์ด';
    case 'checks':
      return 'เมื่อติ๊กเช็กลิสต์ครบทุกข้อ';
    case 'due':
      return t.mins ? `${t.mins > 0 ? 'ก่อนครบกำหนด' : 'เลยกำหนดมาแล้ว'} ${span(t.mins)}` : 'เมื่อถึงกำหนด';
    case 'time':
      return `${days(t)} ${t.time} น.`;
  }
}

/** Who 'me' is, by what sets the rule off. A clock is nobody. */
export const starter = (on: On): string =>
  ({ button: 'คนที่กด', add: 'คนที่สร้าง', move: 'คนที่ย้าย', done: 'คนที่ติ๊ก', undone: 'คนที่ติ๊ก', checks: 'คนที่ติ๊ก' })[
    on as string
  ] ?? 'คนที่ทำ';

/** One thing it does: "ย้ายไปบนสุดของ เสร็จแล้ว". */
export function doText(b: Board, a: TkAct, on: On): string {
  switch (a.do) {
    case 'move':
      return `ย้ายไป${a.top ? 'บนสุด' : 'ท้าย'}ของ ${list(b, a.list)}`;
    case 'done':
      return a.on ? 'ติ๊กว่าเสร็จ' : 'เอาติ๊กเสร็จออก';
    case 'label':
      return a.on ? `ติดป้าย ${label(b, a.label)}` : `เอาป้าย ${label(b, a.label)} ออก`;
    case 'who': {
      const who = a.uid === 'me' ? starter(on) : ` ${nameOf(a.uid)} `;
      return (a.on ? `มอบหมายให้${who}` : `เอา${who}ออกจากการ์ด`).trim();
    }
    case 'due':
      if (a.days === null) return 'ลบวันครบกำหนด';
      return a.days < 2 ? `ให้ครบกำหนด${a.days ? 'พรุ่งนี้' : 'วันนี้'}` : `ให้ครบกำหนดในอีก ${a.days} วัน`;
    case 'check':
      return `เพิ่มเช็กลิสต์ ${quote(a.title)}${a.items.length ? ` ${a.items.length} ข้อ` : ''}`;
    case 'comment':
      return `เขียนความคิดเห็น ${quote(a.text)}`;
    case 'archive':
      return 'เก็บเข้าคลัง';
    case 'add':
      return `เพิ่มการ์ด ${quote(a.title)} ใน ${list(b, a.list)}`;
    case 'sort':
      return `เรียง ${list(b, a.list)} ตาม${a.by === 'due' ? 'วันครบกำหนด' : 'ชื่อ'}`;
    case 'clear':
      return a.to
        ? `ย้ายการ์ดทั้งหมดใน ${list(b, a.list)} ไป ${list(b, a.to)}`
        : `เก็บการ์ดทั้งหมดใน ${list(b, a.list)} เข้าคลัง`;
  }
}

/** Everything it does, in one breath. */
export function doAll(b: Board, { trig, acts }: Draft): string {
  const said = acts.map((a) => doText(b, a, trig.on));
  const last = said.pop() ?? '';
  return said.length ? `${said.join(', ')} แล้ว${last}` : last;
}

/** The whole rule as one sentence: "เมื่อติ๊กเสร็จ → ย้ายไปบนสุดของ เสร็จแล้ว". */
export const ruleText = (b: Board, r: Draft) => `${whenText(b, r.trig)} → ${doAll(b, r)}`;

const pressed = (on: On) => on === 'button' || on === 'board';
/** The name a rule gets when its maker gives none: a button says what it does, the others the sentence. */
export function autoName(b: Board, r: Draft): string {
  const s = pressed(r.trig.on) ? doAll(b, r) : ruleText(b, r);
  return s.length > TK_NAME_MAX ? `${s.slice(0, TK_NAME_MAX - 1)}…` : s;
}
/** The name a person gave it, or '' for a proposed one (which may be from before a column got another name). */
export const ownName = (r: TkRule) => (pressed(r.trig.on) || !r.name.includes(' → ') ? r.name : '');

/** It names a column or a label that is not there any more, so it does less than it says. */
export const broken = (b: Board, r: Draft) => [AWAY, GONE].some((x) => ruleText(b, r).includes(x));

/** Ready-made rules for this board, from the columns and labels it has, without the ones it already has. */
export function ideas(b: Board): Draft[] {
  const at = (kind: string) => b.cols.find((c) => c.kind === kind);
  const n = (x: { id: string } | undefined) => Number(x?.id ?? 0);
  const done = n(at('done') ?? (b.cols.length > 1 ? b.cols.at(-1) : undefined));
  const doing = n(at('doing'));
  const review = n(at('review'));
  const todo = n(at('todo') ?? b.cols[0]);
  // a label that says "hurry": by its name, or a red one with no name of its own ("Bug" is red too)
  const hot = n(
    b.labels.find((l) => /ด่วน|urgent|สำคัญ|hot|priority/i.test(l.name)) ??
      b.labels.find((l) => !l.name.trim() && /^#(e5484d|c23038|eb5a46|f87168)$/i.test(l.color)),
  );
  const all: (Draft | false)[] = [
    !!done && { trig: { on: 'done' }, acts: [{ do: 'move', list: done, top: true }] },
    !!doing && {
      trig: { on: 'move', list: doing },
      acts: [
        { do: 'who', uid: 'me', on: true },
        { do: 'due', days: 3 },
      ],
    },
    !!review && { trig: { on: 'checks' }, acts: [{ do: 'move', list: review, top: true }] },
    !!hot && { trig: { on: 'due', mins: 1440 }, acts: [{ do: 'label', label: hot, on: true }] },
    { trig: { on: 'due', mins: -1440 }, acts: [{ do: 'comment', text: 'เลยกำหนดแล้ว ติดอะไรอยู่หรือเปล่า' }] },
    !!todo && {
      trig: { on: 'time', time: '09:00', wd: [1] },
      acts: [{ do: 'add', list: todo, title: 'วางแผนงานสัปดาห์นี้' }],
    },
    !!done && { trig: { on: 'time', time: '18:00', wd: [5] }, acts: [{ do: 'clear', list: done }] },
    !!doing && {
      name: 'รับงานนี้',
      trig: { on: 'button' },
      acts: [
        { do: 'who', uid: 'me', on: true },
        { do: 'move', list: doing },
      ],
    },
    !!todo && { name: 'เรียงงานตามกำหนด', trig: { on: 'board' }, acts: [{ do: 'sort', list: todo, by: 'due' }] },
  ];
  const had = new Set(b.rules.map((r) => ruleText(b, r)));
  return all.filter((r): r is Draft => !!r && !had.has(ruleText(b, r)));
}

// ── history ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** One line: what one person did, to one card several times or to several cards at once. */
export interface Line {
  by: string;
  text: string;
  cards: number[];
  /** How often, when it was to the same card (or to the board). */
  n: number;
  at: number;
  /** The oldest of them. */
  from: number;
}
const GAP = 5 * 60_000;

/** A run of the same work as one line: ten new cards or five edits of a text are one thing a person did. */
export function foldLog(b: Board | undefined, log: TkLogEntry[]): Line[] {
  const out: (Line & { kind: string })[] = [];
  for (const e of log) {
    const text = logText(b, { by: e.uid, kind: e.kind, data: e.data, at: e.at });
    const l = out.at(-1);
    const run =
      l &&
      l.by === e.uid &&
      l.kind === e.kind &&
      l.text === text &&
      l.from - e.at <= GAP &&
      dayOf(l.at) === dayOf(e.at);
    if (run && e.card !== undefined && l.cards.length && l.n === 1 && !l.cards.includes(e.card)) l.cards.push(e.card);
    else if (run && l.cards.length < 2 && l.cards[0] === e.card) l.n++;
    else {
      out.push({
        by: e.uid,
        kind: e.kind,
        text,
        cards: e.card === undefined ? [] : [e.card],
        n: 1,
        at: e.at,
        from: e.at,
      });
      continue;
    }
    l.from = e.at;
  }
  return out;
}
