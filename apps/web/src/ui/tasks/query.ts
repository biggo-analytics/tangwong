/**
 * Search operators for the task boards: `@name #label board:x list:x label:x due:x has:x is:x sort:x`, any of them
 * negated with a leading `-`. Pure: it reads cards and boards already on the client; the free words are what the
 * server is asked for, the operators only narrow (and order) what is found.
 */
import type { Board, Card } from './data';

export type Op = { key: string; val: string; neg: boolean };
export type Query = { words: string[]; ops: Op[]; sort: { key: string; dir: 1 | -1 } | null };

const KEYS = new Set(['board', 'list', 'label', 'due', 'has', 'is', 'sort', 'who']);

/** Split on spaces, keeping "quoted phrases" whole. */
function tokens(q: string): string[] {
  return [...q.matchAll(/(?:[^\s"]+:)?"[^"]*"|\S+/g)].map((m) => m[0]);
}
const unq = (s: string) => s.replace(/^"|"$/g, '').replace(/"/g, '');

export function parseQuery(q: string): Query {
  const words: string[] = [];
  const ops: Op[] = [];
  let sort: Query['sort'] = null;
  for (const raw of tokens(q)) {
    const neg = raw.startsWith('-') && raw.length > 1;
    const t = neg ? raw.slice(1) : raw;
    const m = /^([a-z]+):(.*)$/i.exec(t);
    if (m && KEYS.has((m[1] as string).toLowerCase())) {
      const key = (m[1] as string).toLowerCase();
      const val = unq(m[2] as string).trim();
      if (!val) continue;
      if (key === 'sort') {
        const desc = val.startsWith('-');
        sort = { key: desc ? val.slice(1) : val, dir: desc !== neg ? -1 : 1 };
      } else ops.push({ key, val, neg });
    } else if ((t.startsWith('@') || t.startsWith('#')) && t.length > 1) {
      ops.push({ key: t[0] === '@' ? 'who' : 'label', val: unq(t.slice(1)), neg });
    } else words.push(unq(raw));
  }
  return { words: words.filter(Boolean), ops, sort };
}

/** The text sent to the server: the free words together. */
export const serverText = (p: Query) => p.words.join(' ').slice(0, 100);
/** Words and operators both count as "a search" once there is something to look for. */
export const hasQuery = (p: Query) => p.words.length > 0 || p.ops.length > 0;

const has = (s: string, v: string) => s.toLowerCase().includes(v.toLowerCase());
const ME_WORDS = new Set(['me', 'ฉัน', 'ผม', 'เรา']);
const DAY = 86_400_000;
const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

type Ctx = { me: string; nameOf: (uid: string) => string; now?: number };

function dueMatches(k: Card, v: string, now: number): boolean {
  const today = iso(new Date(now));
  const word = v.toLowerCase();
  if (word === 'none' || word === 'ไม่มี') return !k.due;
  if (!k.due) return false;
  if (word === 'late' || word === 'เลย') return !k.done && k.due < today;
  if (word === 'today' || word === 'วันนี้') return k.due === today;
  if (word === 'tomorrow' || word === 'พรุ่งนี้') return k.due === iso(new Date(now + DAY));
  if (word === 'week' || word === 'สัปดาห์') return k.due >= today && k.due <= iso(new Date(now + 7 * DAY));
  if (word === 'month' || word === 'เดือน') return k.due >= today && k.due <= iso(new Date(now + 31 * DAY));
  const cmp = /^(<=|>=|<|>)(\d{4}-\d{2}-\d{2})$/.exec(v);
  if (cmp) {
    const d = cmp[2] as string;
    return cmp[1] === '<' ? k.due < d : cmp[1] === '<=' ? k.due <= d : cmp[1] === '>' ? k.due > d : k.due >= d;
  }
  return k.due === v || k.due.startsWith(v);
}

function opMatches(op: Op, k: Card, b: Board, cx: Ctx): boolean {
  const v = op.val;
  switch (op.key) {
    case 'who':
      return ME_WORDS.has(v.toLowerCase())
        ? k.who.includes(cx.me)
        : v === 'none'
          ? !k.who.length
          : k.who.some((u) => has(cx.nameOf(u), v));
    case 'label':
      return k.lbs.some((id) => has(b.labels.find((l) => l.id === id)?.name ?? '', v));
    case 'board':
      return has(b.name, v);
    case 'list':
      return has(b.cols.find((c) => c.id === k.col)?.name ?? '', v);
    case 'due':
      return dueMatches(k, v, cx.now ?? Date.now());
    case 'has': {
      const w = v.toLowerCase();
      if (w === 'desc' || w === 'รายละเอียด') return k.hasDesc;
      if (w === 'due' || w === 'วันครบ') return !!k.due;
      if (w === 'who' || w === 'คน') return k.who.length > 0;
      if (w === 'label' || w === 'ป้าย') return k.lbs.length > 0;
      if (w === 'check' || w === 'เช็กลิสต์') return k.ckN[1] > 0;
      if (w === 'comment' || w === 'ความเห็น') return k.comN > 0;
      if (w === 'cover' || w === 'ปก') return !!k.cover;
      if (w === 'att' || w === 'แนบ') return k.att.length > 0;
      return false;
    }
    case 'is': {
      const w = v.toLowerCase();
      if (w === 'done' || w === 'เสร็จ') return k.done;
      if (w === 'open' || w === 'ค้าง') return !k.done;
      if (w === 'archived' || w === 'คลัง') return !!k.archivedAt;
      if (w === 'template' || w === 'เทมเพลต') return !!k.tpl;
      if (w === 'watching' || w === 'ติดตาม') return !!k.watch;
      if (w === 'mine' || w === 'ของฉัน') return k.who.includes(cx.me);
      return false;
    }
    default:
      return true;
  }
}

/** Does the card pass every operator (a `-` operator must not match)? */
export function passes(p: Query, k: Card, b: Board, cx: Ctx): boolean {
  return p.ops.every((op) => opMatches(op, k, b, cx) !== op.neg);
}
/** Do the free words all appear in the title or a label name (a card the server did not hand back)? */
export function wordsMatch(p: Query, k: Card, b: Board): boolean {
  const lb = k.lbs.map((id) => b.labels.find((l) => l.id === id)?.name ?? '').join(' ');
  return p.words.every((w) => has(`${k.title} ${lb}`, w));
}

export function sorter(p: Query): ((a: { c: Card }, b: { c: Card }) => number) | null {
  if (!p.sort) return null;
  const { key, dir } = p.sort;
  const val = (c: Card): string | number =>
    key === 'due' ? c.due || '9999' : key === 'title' ? c.title : key === 'created' ? c.createdAt : c.activeAt;
  if (!['due', 'title', 'created', 'active'].includes(key)) return null;
  return (a, b) => {
    const x = val(a.c);
    const y = val(b.c);
    return (x < y ? -1 : x > y ? 1 : 0) * dir;
  };
}

export const OPERATOR_HELP = [
  ['@ชื่อ', 'การ์ดของคนนั้น (@ฉัน = ของฉัน)'],
  ['#ป้าย หรือ label:ป้าย', 'มีป้ายนี้'],
  ['board:ชื่อ  list:ชื่อ', 'อยู่ในบอร์ด/คอลัมน์นี้'],
  ['due:today|week|month|late|none|2027-01-08', 'วันครบกำหนด'],
  ['has:desc|due|who|label|check|comment|cover', 'มีสิ่งนี้อยู่'],
  ['is:done|open|archived|template|watching', 'สถานะการ์ด'],
  ['sort:due|title|created|active (ใส่ - ข้างหน้าเพื่อกลับด้าน)', 'เรียงผล'],
  ['-คำ  -@ชื่อ  -is:done', 'ใส่ - เพื่อไม่เอา'],
] as const;
