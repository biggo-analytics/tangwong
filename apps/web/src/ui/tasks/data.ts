/**
 * Task boards PREVIEW: fake in-memory data and the rules around it. Nothing here touches the protocol, the Worker or
 * storage; it exists to show how the feature will look and behave before the backend is built.
 */
import { effect, signal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';

export const ME = 'คุณ';
export const DAY = 86_400_000;
export const PEOPLE = ['คุณ', 'ตุ่น', 'มด', 'แพรว', 'บอย', 'Big'] as const;
export const COLORS = [
  '#3a8fd8',
  '#9a62d6',
  '#e5484d',
  '#e9a23b',
  '#2c9d6a',
  '#e0745a',
  '#5b6472',
  '#d6458f',
  '#14a3a3',
];
const WHO_COLOR: Record<string, string> = {
  คุณ: '#4a4fe0',
  ตุ่น: '#e0745a',
  มด: '#2c9d6a',
  แพรว: '#9a62d6',
  บอย: '#4a8be0',
  Big: '#d23c42',
};
export const whoColor = (n: string) => WHO_COLOR[n] ?? '#5b6472';

export type Cover = { type: 'img' | 'color'; val: string; size: 'half' | 'full' };
export type Att = {
  kind: 'img' | 'video' | 'file' | 'link' | 'card';
  name: string;
  url?: string;
  size?: number;
  boardId?: string;
  cardId?: string;
};
export type Item = { t: string; d: boolean; who?: string; due?: string };
export type Comment = { w: string; t: string; img?: string; ts: string; edited?: boolean; rx: Record<string, number> };
export type Field = {
  id: string;
  name: string;
  type: 'text' | 'number' | 'date' | 'check' | 'drop';
  opts: string[];
  front: boolean;
};
export type FieldValue = string | number | boolean;
export type Card = {
  id: string;
  col: string;
  title: string;
  who: string[];
  lbs: string[];
  start: string;
  due: string;
  dueTime?: string;
  rem?: string;
  rep?: string;
  done: boolean;
  desc: string;
  ck: Item[];
  com: Comment[];
  log: [string, string, string][];
  att: Att[];
  cover: Cover | null;
  created: number;
  active: number;
  hideDone?: boolean;
  watch?: boolean;
  fields: Record<string, FieldValue>;
};
export type Label = { id: string; name: string; color: string };
export type Col = { id: string; name: string; collapsed?: boolean };
export type Board = {
  id: string;
  name: string;
  color: string;
  members: string[];
  labels: Label[];
  cols: Col[];
  cards: Card[];
  templates: Card[];
  fields: Field[];
  view: 'board' | 'table';
  vis: 'members' | 'house';
};
export type Filter = {
  q: string;
  who: string[];
  noWho: boolean;
  lbs: string[];
  noLb: boolean;
  due: string[];
  status: '' | 'done' | 'open';
  act: '' | 'w1' | 'w2' | 'w4' | 'idle';
  mode: 'any' | 'all';
};
export const NO_FILTER: Filter = {
  q: '',
  who: [],
  noWho: false,
  lbs: [],
  noLb: false,
  due: [],
  status: '',
  act: '',
  mode: 'any',
};

let seq = 100;
export const uid = (p: string) => `${p}${++seq}`;
export const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

const ago = (d: number) => Date.now() - d * DAY;
const day = (d: number) => new Date(Date.now() + d * DAY).toISOString().slice(0, 10);

/** Two generated pictures (no image files in the repo): a gradient with a caption. */
const svgImg = (a: string, b: string, text: string) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="270"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="480" height="270" fill="url(#g)"/><text x="240" y="145" font-family="sans-serif" font-size="26" fill="#fff" text-anchor="middle">${text}</text></svg>`,
  )}`;
export const IMG1 = svgImg('#7ad0b0', '#3a8fd8', 'แผนภาพ contract map');
export const IMG2 = svgImg('#f6c26b', '#e0745a', 'ภาพหน้าจอ');

export function blank(col: string, title: string, over: Partial<Card> = {}): Card {
  const now = Date.now();
  return {
    id: uid('k'),
    col,
    title,
    who: [],
    lbs: [],
    start: '',
    due: '',
    done: false,
    desc: '',
    ck: [],
    com: [],
    log: [[ME, 'สร้างการ์ด', 'เมื่อกี้']],
    att: [],
    cover: null,
    created: now,
    active: now,
    fields: {},
    ...over,
  };
}

function seed(): Board[] {
  const f1: Field = { id: 'f1', name: 'ประมาณ (ชม.)', type: 'number', opts: [], front: true };
  const f2: Field = { id: 'f2', name: 'ความสำคัญ', type: 'drop', opts: ['ต่ำ', 'กลาง', 'สูง'], front: true };
  const f3: Field = { id: 'f3', name: 'ต้องรีวิว', type: 'check', opts: [], front: false };
  const f4: Field = { id: 'f4', name: 'ลิงก์ spec', type: 'text', opts: [], front: false };
  const f5: Field = { id: 'f5', name: 'ส่งลูกค้า', type: 'date', opts: [], front: false };
  const s = (c: Partial<Card> & { id: string; col: string; title: string }): Card => ({
    ...blank(c.col, c.title),
    log: [],
    ...c,
  });
  const settlement: Board = {
    id: 'b1',
    name: 'Settlement',
    color: 'linear-gradient(135deg,#4a4fe0,#7a55d0)',
    members: ['คุณ', 'ตุ่น', 'มด', 'Big'],
    labels: [
      { id: 'api', name: 'API', color: '#3a8fd8' },
      { id: 'ui', name: 'หน้าจอ', color: '#9a62d6' },
      { id: 'bug', name: 'บั๊ก', color: '#e5484d' },
      { id: 'urgent', name: 'ด่วน', color: '#e9a23b' },
    ],
    cols: [
      { id: 'c1', name: 'รอทำ' },
      { id: 'c2', name: 'กำลังทำ' },
      { id: 'c3', name: 'รอตรวจ' },
      { id: 'c4', name: 'เสร็จแล้ว' },
    ],
    fields: [f1, f2, f3, f4, f5],
    view: 'board',
    vis: 'members',
    templates: [
      s({
        id: 't1',
        col: 'c1',
        title: 'เพิ่มรายงานใหม่',
        lbs: ['ui'],
        ck: [
          { t: 'ออกแบบตาราง', d: false },
          { t: 'ต่อ API', d: false },
          { t: 'ส่งออก PDF', d: false },
        ],
        fields: { f1: 8, f2: 'กลาง' },
      }),
    ],
    cards: [
      s({
        id: 'k1',
        col: 'c1',
        title: 'เพิ่มสีกล่อง gen ตามประเภทโรงไฟฟ้า',
        who: ['คุณ'],
        lbs: ['ui'],
        due: day(14),
        dueTime: '18:00',
        desc: 'รอ API เสร็จแล้วปรับตาม',
        ck: [
          { t: 'ดึงสีจาก API', d: true, who: 'ตุ่น' },
          { t: 'ใส่สีในกล่อง', d: false, who: 'คุณ', due: day(3) },
          { t: 'เช็กโหมดกลางคืน', d: false, who: 'มด', due: day(6) },
        ],
        com: [{ w: 'ตุ่น', t: 'API พร้อมแล้วนะ', img: IMG2, ts: '2 ชม.ที่แล้ว', rx: { '👍': 1 } }],
        log: [['มด', 'สร้างการ์ด', '5 ม.ค.']],
        att: [
          { kind: 'img', name: 'contract-map.png', url: IMG1 },
          { kind: 'file', name: 'สเปก.pdf' },
          { kind: 'video', name: 'สาธิตหน้าจอ.mp4' },
          { kind: 'card', name: '', boardId: 'b1', cardId: 'k2' },
          {
            kind: 'link',
            name: 'API contract-mapping',
            url: 'https://settlement-dev.example/api/contract-mapping?group=125',
          },
        ],
        cover: { type: 'img', val: IMG1, size: 'half' },
        created: ago(9),
        active: ago(1),
        fields: { f1: 6, f2: 'กลาง', f3: true, f4: 'https://example.com/spec' },
      }),
      s({
        id: 'k2',
        col: 'c2',
        title: 'คำนวณค่าปรับสมดุลรายชั่วโมง',
        who: ['มด', 'Big'],
        lbs: ['api', 'urgent'],
        start: day(-5),
        due: day(-1),
        log: [['Big', 'ย้ายจาก รอทำ ไป กำลังทำ', '20 ธ.ค.']],
        created: ago(12),
        active: ago(3),
        fields: { f1: 12, f2: 'สูง' },
      }),
      s({
        id: 'k3',
        col: 'c2',
        title: 'หน้าสรุปใบแจ้งหนี้',
        who: ['ตุ่น'],
        lbs: ['ui'],
        due: day(1),
        ck: [
          { t: 'ตาราง', d: true },
          { t: 'ส่งออก PDF', d: false, who: 'ตุ่น', due: day(1) },
        ],
        cover: { type: 'color', val: '#e9a23b', size: 'half' },
        created: ago(6),
        active: ago(20),
        fields: { f1: 5, f2: 'กลาง', f5: day(5) },
      }),
      s({
        id: 'k4',
        col: 'c3',
        title: 'แก้หน่วย kWh ในกราฟ',
        lbs: ['bug'],
        com: [{ w: 'Big', t: 'ดูแล้วโอเค', ts: 'เมื่อวาน', rx: {} }],
        created: ago(4),
        active: ago(2),
        fields: { f2: 'ต่ำ', f3: true },
      }),
      s({
        id: 'k5',
        col: 'c4',
        title: 'สำรองฐานข้อมูลรายเดือน',
        who: ['Big'],
        due: day(-5),
        done: true,
        created: ago(30),
        active: ago(35),
        fields: { f1: 2 },
      }),
    ],
  };
  const house: Board = {
    id: 'b2',
    name: 'งานบ้าน ตั้งวง',
    color: 'linear-gradient(135deg,#2c9d6a,#7ad0b0)',
    members: ['คุณ', 'แพรว', 'บอย'],
    labels: [{ id: 'fun', name: 'สนุก', color: '#d6458f' }],
    cols: [
      { id: 'c1', name: 'ไอเดีย' },
      { id: 'c2', name: 'กำลังทำ' },
      { id: 'c3', name: 'เสร็จแล้ว' },
    ],
    fields: [],
    templates: [],
    view: 'board',
    vis: 'house',
    cards: [
      s({
        id: 'k9',
        col: 'c1',
        title: 'จัดปาร์ตี้ปีใหม่',
        who: ['แพรว'],
        lbs: ['fun'],
        due: day(6),
        created: ago(2),
        active: ago(1),
      }),
    ],
  };
  return [settlement, house];
}

export const boards = signal<Board[]>(seed());
/** Bumped by every change: the data is a plain object, so a screen reads `rev.value` to redraw. */
export const rev = signal(0);
/** Read at the top of a screen so it redraws on every change (a bare `rev.value;` would be dropped by the build). */
export function useRev(): number {
  const [n, set] = useState(0);
  useEffect(() => {
    let first = true;
    return effect(() => {
      void rev.value;
      if (first) first = false;
      else set((x) => x + 1);
    });
  }, []);
  return n;
}
export const touch = () => {
  rev.value++;
};
export type ArchivedCard = { b: string; k: Card; at: number };
export type ArchivedList = { b: string; col: Col; cards: Card[]; at: number };
export const archived: ArchivedCard[] = [];
export const archivedCols: ArchivedList[] = [];
{
  // a little archive to look at: two cards and one whole list, archived on different days
  const gone = (days: number) => Date.now() - days * 86_400_000;
  archived.push(
    { b: 'b1', k: blank('c1', 'ทดลองกราฟแบบเก่า', { desc: 'เลิกใช้แล้ว' }), at: gone(3) },
    { b: 'b1', k: blank('c3', 'ตรวจสอบรายงานไตรมาสก่อน', { who: ['ตุ่น'] }), at: gone(12) },
    { b: 'b2', k: blank('c1', 'ซื้อพวงมาลัยปีใหม่'), at: gone(20) },
  );
  archivedCols.push({
    b: 'b1',
    col: { id: 'c9', name: 'ไอเดียที่พักไว้' },
    cards: [blank('c9', 'ลองทำ dashboard สำรอง'), blank('c9', 'ย้ายไป API รุ่นใหม่')],
    at: gone(8),
  });
}

export const findBoard = (id: string | null) => boards.value.find((b) => b.id === id);
export const labelOf = (b: Board, id: string) => b.labels.find((l) => l.id === id);
export const colName = (b: Board, id: string) => b.cols.find((c) => c.id === id)?.name ?? '';

export function log(k: Card, text: string) {
  k.log.unshift([ME, text, 'เมื่อกี้']);
  k.active = Date.now();
}

const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
export const fmt = (iso: string) => {
  const d = new Date(`${iso}T12:00:00`);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
};
export const fmtTs = (ms: number) => {
  const d = new Date(ms);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
};
const dueAt = (iso: string) => Date.parse(`${iso}T18:00:00`) - Date.now();
export type DueState = '' | 'done' | 'late' | 'soon';
export function dueState(k: { due: string; done: boolean }): DueState {
  if (!k.due) return '';
  if (k.done) return 'done';
  const t = dueAt(k.due);
  return t < 0 ? 'late' : t < DAY ? 'soon' : '';
}
export const itemDue = (i: Item): DueState =>
  i.due && !i.d ? (dueAt(i.due) < 0 ? 'late' : dueAt(i.due) < DAY ? 'soon' : '') : '';

/** The checklist item due soonest and not done, with its assignee: what the card front shows. */
export function nextItem(k: Card): Item | null {
  const open = k.ck.filter((i) => !i.d && i.due).sort((a, b) => (a.due ?? '').localeCompare(b.due ?? ''));
  return open[0] ?? null;
}
/** A card is "mine" when I am on it or an open checklist item is assigned to me. */
export const isMine = (k: Card) => k.who.includes(ME) || k.ck.some((i) => !i.d && i.who === ME);

export function filterCount(f: Filter): number {
  return (
    (f.q ? 1 : 0) +
    f.who.length +
    (f.noWho ? 1 : 0) +
    f.lbs.length +
    (f.noLb ? 1 : 0) +
    f.due.length +
    (f.status ? 1 : 0) +
    (f.act ? 1 : 0)
  );
}

/** The 6 categories of the filter: words, people, labels, due date, status, activity; "any" or "all" matching. */
export function visible(k: Card, f: Filter): boolean {
  const all = f.mode === 'all';
  const pass = (hits: boolean[]) => (all ? hits.every(Boolean) : hits.some(Boolean));
  if (f.q) {
    const ws = f.q.split(/\s+/).filter(Boolean);
    if (!ws.some((w) => `${k.title} ${k.desc}`.includes(w))) return false;
  }
  if (f.who.length || f.noWho) {
    const hits = f.who.map((w) => k.who.includes(w) || k.ck.some((i) => !i.d && i.who === w));
    if (f.noWho) hits.push(!k.who.length);
    if (!pass(hits)) return false;
  }
  if (f.lbs.length || f.noLb) {
    const hits = f.lbs.map((l) => k.lbs.includes(l));
    if (f.noLb) hits.push(!k.lbs.length);
    if (!pass(hits)) return false;
  }
  if (f.due.length) {
    const t = k.due ? dueAt(k.due) : null;
    const m: Record<string, boolean> = {
      late: t !== null && t < 0 && !k.done,
      day: t !== null && t >= 0 && t < DAY,
      week: t !== null && t >= 0 && t < 7 * DAY,
      month: t !== null && t >= 0 && t < 31 * DAY,
      none: !k.due,
    };
    if (!pass(f.due.map((x) => !!m[x]))) return false;
  }
  if (f.status === 'done' && !k.done) return false;
  if (f.status === 'open' && k.done) return false;
  if (f.act) {
    const age = Date.now() - k.active;
    if (f.act === 'w1' && age > 7 * DAY) return false;
    if (f.act === 'w2' && age > 14 * DAY) return false;
    if (f.act === 'w4' && age > 28 * DAY) return false;
    if (f.act === 'idle' && age <= 28 * DAY) return false;
  }
  return true;
}

/** The search operators offered as chips under the global search box. */
export const OPS: [string, string][] = [
  ['@มด', 'งานที่มอบให้มด'],
  ['@me', 'งานของฉัน'],
  ['#บั๊ก', 'ป้าย'],
  ['board:Settlement', 'ในบอร์ด'],
  ['list:กำลังทำ', 'ในคอลัมน์'],
  ['due:overdue', 'เลยกำหนด'],
  ['due:week', 'ครบภายใน 7 วัน'],
  ['due:complete', 'เสร็จแล้ว'],
  ['has:attachments', 'มีไฟล์แนบ'],
  ['has:cover', 'มีปก'],
  ['-has:members', 'ไม่มีคนรับ'],
  ['created:7', 'สร้างใน 7 วัน'],
  ['edited:3', 'แก้ใน 3 วัน'],
  ['comment:API', 'คำในความคิดเห็น'],
  ['checklist:สี', 'คำในเช็กลิสต์'],
  ['is:archived', 'อยู่ในคลัง'],
  ['sort:due', 'เรียงตามวันครบ'],
];

const span = (v: string) => (v === 'day' ? 1 : v === 'week' ? 7 : v === 'month' ? 31 : Number(v));
/** One search term against one card; `sort:` terms always match and set the order. */
function term(t0: string, bb: Board, c: Card, arch: boolean): { ok: boolean; sort?: string } {
  let t = t0;
  let neg = false;
  if (t.startsWith('-') && t.length > 1) {
    neg = true;
    t = t.slice(1);
  }
  t = t.replaceAll('"', '');
  const [op = '', ...rest] = t.split(':');
  const v = rest.join(':');
  const age = (d: number) => (Date.now() - d) / DAY;
  const dueT = c.due ? dueAt(c.due) : null;
  let ok: boolean;
  let sort: string | undefined;
  if (t.startsWith('@')) {
    const n = t.slice(1);
    ok = n === 'me' ? c.who.includes(ME) : c.who.some((w) => w.includes(n));
  } else if (t.startsWith('#')) ok = c.lbs.some((id) => labelOf(bb, id)?.name.includes(t.slice(1)));
  else if (v && op === 'board') ok = bb.name.toLowerCase().includes(v.toLowerCase());
  else if (v && op === 'list') ok = colName(bb, c.col).includes(v);
  else if (v && op === 'label') ok = c.lbs.some((id) => labelOf(bb, id)?.name.includes(v));
  else if (v && op === 'member') ok = c.who.some((w) => w.includes(v));
  else if (v && op === 'due') {
    ok =
      v === 'overdue'
        ? dueT !== null && dueT < 0 && !c.done
        : v === 'complete'
          ? c.done
          : v === 'incomplete'
            ? !c.done
            : dueT !== null && dueT >= 0 && dueT < span(v) * DAY;
  } else if (v && op === 'has')
    ok =
      v === 'attachments'
        ? c.att.length > 0
        : v === 'cover'
          ? !!c.cover
          : v === 'description'
            ? !!c.desc
            : v === 'members'
              ? c.who.length > 0
              : v === 'checklist' && c.ck.length > 0;
  else if (v && op === 'created') ok = age(c.created) <= span(v);
  else if (v && op === 'edited') ok = age(c.active) <= span(v);
  else if (v && op === 'name') ok = c.title.includes(v);
  else if (v && op === 'description') ok = c.desc.includes(v);
  else if (v && op === 'comment') ok = c.com.some((x) => x.t.includes(v));
  else if (v && op === 'checklist') ok = c.ck.some((x) => x.t.includes(v));
  else if (v && op === 'is') ok = v === 'archived' ? arch : v === 'open' ? !arch : v === 'done' && c.done;
  else if (v && op === 'sort') {
    sort = v;
    ok = true;
  } else
    ok = `${c.title} ${c.desc} ${c.com.map((x) => x.t).join(' ')} ${c.ck.map((x) => x.t).join(' ')}`
      .toLowerCase()
      .includes(t.toLowerCase());
  return { ok: neg ? !ok : ok, sort };
}

export type Hit = { bb: Board; c: Card; arch: boolean };
/** Every card of every board (and the archive with `is:archived`) that matches all the terms of `q`. */
export function search(q: string): Hit[] {
  const toks = q.match(/"[^"]+"|\S+/g) ?? [];
  const wantArch = /is:archived/.test(q);
  let sort = '';
  const hits: Hit[] = [];
  const test = (bb: Board, c: Card, arch: boolean) => {
    if (arch !== wantArch) return;
    for (const t of toks) {
      const r = term(t, bb, c, arch);
      if (r.sort) sort = r.sort;
      if (!r.ok) return;
    }
    hits.push({ bb, c, arch });
  };
  for (const bb of boards.value) for (const c of bb.cards) test(bb, c, false);
  for (const a of archived) {
    const bb = findBoard(a.b);
    if (bb) test(bb, a.k, true);
  }
  if (sort === 'due') hits.sort((a, b) => (a.c.due || '9999').localeCompare(b.c.due || '9999'));
  else if (sort === 'edited') hits.sort((a, b) => b.c.active - a.c.active);
  else hits.sort((a, b) => b.c.created - a.c.created);
  return hits;
}

/** Move a card to a column, before `target` (or after it), or at the end; logs where it went. */
export function placeCard(b: Board, id: string, col: string, target: string | null, after: boolean) {
  const k = b.cards.find((x) => x.id === id);
  if (!k || id === target) return;
  const from = colName(b, k.col);
  b.cards.splice(b.cards.indexOf(k), 1);
  k.col = col;
  if (target) {
    const t = b.cards.findIndex((x) => x.id === target);
    b.cards.splice(after ? t + 1 : t, 0, k);
  } else b.cards.push(k);
  const to = colName(b, col);
  log(k, from === to ? `เปลี่ยนลำดับใน ${to}` : `ย้ายจาก ${from} ไป ${to}`);
  touch();
}

export function newBoard(name: string, members: string[], tpl: string, vis: Board['vis']): Board {
  const from = tpl.startsWith('b') ? findBoard(tpl) : undefined;
  const sets: Record<string, string[]> = {
    s0: ['รอทำ', 'กำลังทำ', 'รอตรวจ', 'เสร็จแล้ว'],
    s1: ['ไอเดีย', 'กำลังทำ', 'เสร็จแล้ว'],
    s2: [],
  };
  const b: Board = {
    id: uid('b'),
    name,
    color: 'linear-gradient(135deg,#e9a23b,#e0745a)',
    members,
    labels: from ? clone(from.labels) : [{ id: uid('l'), name: '', color: COLORS[0] ?? '#3a8fd8' }],
    cols: from
      ? from.cols.map((c) => ({ id: uid('c'), name: c.name }))
      : (sets[tpl] ?? []).map((n) => ({ id: uid('c'), name: n })),
    cards: [],
    templates: from ? clone(from.templates) : [],
    fields: from ? clone(from.fields) : [],
    view: 'board',
    vis,
  };
  if (from) for (const t of b.templates) t.col = b.cols[0]?.id ?? '';
  boards.value = [...boards.value, b];
  return b;
}

/** The fake house storage the attach limits are shown against (the real numbers come from the backend later). */
export const LIMITS = { fileMB: 10, videoMB: 100, houseMB: 2048, globalMB: 10240, stopMB: 9728 };
/** `usedMB` is this house, `globalMB` all of R2: the free tier (10 GB) must never be passed, so uploads stop at 9.5 GB. */
export const storage = signal({ usedMB: 410, globalMB: 3174 });
/** Alerts for the system owner at 70% and 90% of the global cap (a bell item now; an e-mail hook in the real build). */
export function ownerAlert(): { pct: number; level: 70 | 90 | 0; text: string } {
  const pct = Math.round((storage.value.globalMB / LIMITS.globalMB) * 100);
  const level = pct >= 90 ? 90 : pct >= 70 ? 70 : 0;
  return {
    pct,
    level,
    text: `พื้นที่ไฟล์ทั้งระบบใช้ไป ${(storage.value.globalMB / 1024).toFixed(1)} / ${LIMITS.globalMB / 1024} GB`,
  };
}
/** Why a file cannot be attached, or '' when it can. */
export function attachError(f: { type: string; size: number }): string {
  const mb = f.size / 1_048_576;
  const video = f.type.startsWith('video/');
  if (storage.value.globalMB + mb >= LIMITS.stopMB)
    return 'ที่เก็บไฟล์ของตั้งวงใกล้เต็มทั้งระบบ จึงหยุดรับไฟล์ใหม่ชั่วคราว ไฟล์เดิมยังเปิดได้ ลองลบไฟล์เก่าของบ้านแล้วลองใหม่ภายหลัง';
  if (storage.value.usedMB + mb > LIMITS.houseMB) return 'ที่เก็บไฟล์ของบ้านเต็มแล้ว ต้องลบไฟล์เก่าก่อนจึงแนบเพิ่มได้';
  if (video && mb > LIMITS.videoMB) return `วิดีโอใหญ่เกิน ${LIMITS.videoMB} MB`;
  if (!video && !f.type.startsWith('image/') && mb > LIMITS.fileMB) return `เอกสารใหญ่เกิน ${LIMITS.fileMB} MB`;
  if (f.type.startsWith('image/') && mb > LIMITS.fileMB * 4) return 'รูปใหญ่เกินไป เลือกรูปที่เล็กกว่านี้';
  return '';
}
