import {
  TK_ABOUT_MAX,
  TK_COMMENT_MAX,
  TK_DESC_MAX,
  TK_GOAL_MAX,
  TK_MAX_CHECKS,
  TK_MAX_COMMENTS,
  TK_MAX_FIELDS,
  TK_MAX_ITEMS,
  TK_MAX_LABELS,
  TK_MAX_LINKS,
  TK_MAX_LISTS,
  TK_MAX_OPTIONS,
  TK_MAX_RULES,
  TK_MAX_SPRINTS,
  TK_NAME_MAX,
  TK_PTS_MAX,
  TK_STAGES,
  TK_TITLE_MAX,
  TK_URL_MAX,
  TK_VALUE_MAX,
  type TkFieldType,
  type TkStage,
} from '@tangwong/protocol';
import { dayOf, stageOf, TK_REMINDERS, TK_REPEATS } from '@tangwong/protocol/task-logic';

/*
 * Reads a board out of a file on this device: our own export, a Trello board export, or a CSV. What comes out holds only
 * what a board of the house can hold, with the rest counted so the person hears about it before anything is made.
 * Columns, labels, fields and sprints are numbered from 1 by their place; people are names until they are matched.
 */

export interface PlanCard {
  list: number;
  title: string;
  desc?: string;
  labels?: number[];
  who?: string[];
  start?: string;
  due?: string;
  time?: string;
  rem?: string;
  rep?: string;
  done?: boolean;
  doneAt?: number;
  pts?: number;
  sprint?: number;
  cover?: { val: string; size: 'half' | 'full' };
  vals?: [number, string | number | boolean][];
  checks?: { title: string; items: { text: string; done?: boolean; who?: string; due?: string }[] }[];
  links?: { url: string; name?: string }[];
  comments?: string[];
  /** When it was made, and when somebody last did something with it. */
  at?: number;
  last?: number;
  tpl?: boolean;
  arch?: boolean;
}
export interface Plan {
  from: 'trello' | 'tangwong' | 'csv';
  name: string;
  desc: string;
  color: string;
  agile: boolean;
  lists: { name: string; color?: string; lim?: number; stage?: TkStage; arch?: boolean }[];
  labels: { name: string; color: string }[];
  fields: { name: string; type: TkFieldType; opts?: string[]; front?: boolean }[];
  sprints: Raw[];
  rules: { name: string; trig: Raw; acts: Raw[]; off?: boolean }[];
  cards: PlanCard[];
  /** Everyone a card or a checklist item is for, by name. */
  people: string[];
  /** Files that stay behind, texts that had to be shortened, and whether the file itself leaves older comments out. */
  files: number;
  cut: number;
  old: boolean;
  /** A board has no room for every column of the file: the cards of those that do not fit, and where they go instead. */
  over?: { into: string; cards: { list: number; arch: boolean }[] };
}
/** Anything out of a file: nothing about it is known yet. */
type Raw = Record<string, unknown>;

const obj = (x: unknown): Raw => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Raw) : {});
const arr = (x: unknown): Raw[] => (Array.isArray(x) ? x.map(obj) : []);
const str = (x: unknown) => (typeof x === 'string' ? x : typeof x === 'number' ? String(x) : '');
const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
const strs = (x: unknown) => (Array.isArray(x) ? x.map(str).filter(Boolean) : []);

/** A day that exists, or undefined. */
export function realDay(s: string): string | undefined {
  const ms = /^\d{4}-\d\d-\d\d$/.test(s) ? Date.parse(`${s}T00:00:00Z`) : Number.NaN;
  return Number.isFinite(ms) && new Date(ms).toISOString().startsWith(s) ? s : undefined;
}
/** The first `max` characters, without half of a pair at the end. */
const first = (s: string, max: number) => s.slice(0, max).replace(/[\ud800-\udbff]$/, '');
const oneLine = (s: string) => s.replace(/[\p{Cc}\s]+/gu, ' ').trim();
const lines = (s: string) => s.replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n\t]/gu, '');
/** A long text in pieces that fit, cut at the end of a line where there is one. */
function pieces(s: string, max: number): string[] {
  const out: string[] = [];
  let rest = s;
  while (rest.length > max) {
    const nl = rest.lastIndexOf('\n', max);
    const piece = nl > max / 2 ? rest.slice(0, nl) : first(rest, max);
    out.push(piece);
    rest = rest.slice(piece.length).replace(/^\n/, '');
  }
  return rest.trim() ? [...out, rest] : out;
}

const MOMENT = new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' });
/** Who said something and when, in front of what they said: here it is the importer who says it. */
const quoted = (by: string, at: number | undefined, text: string) =>
  /^\*\*[^*\n]+\*\* · /.test(text)
    ? text
    : `**${oneLine(by).replaceAll('*', '') || 'ไม่ทราบชื่อ'}** · ${at === undefined ? '' : MOMENT.format(at)}\n${text}`;

// ── the common shape ────────────────────────────────────────────────────────────────────────────────────────────────

/** What each reader makes of its file: the names of our own export, not yet cleaned or counted. */
interface Found extends Raw {
  from: Plan['from'];
  lists: Raw[];
  cards: Raw[];
}

function tidy(f: Found): Plan {
  let cut = 0;
  let files = 0;
  const people = new Set<string>();
  const person = (x: unknown) => {
    const name = first(oneLine(str(x)), TK_NAME_MAX);
    if (name) people.add(name);
    return name;
  };
  const short = (x: unknown, max: number, empty = '') => {
    const s = oneLine(str(x));
    if (s.length <= max) return s || empty;
    cut++;
    return `${first(s, max - 1)}…`;
  };
  const day = (x: unknown) => realDay(str(x));
  const hue = (x: unknown) => (/^#[0-9a-f]{6}$/i.test(str(x)) ? str(x) : '');
  const within = (x: unknown, n: number) => {
    const at = num(x);
    return at !== undefined && Number.isInteger(at) && at >= 1 && at <= n ? at : 0;
  };
  /** The column of a card, by its place in the file. */
  const from = (c: Raw) => within(c.list, f.lists.length) || 1;
  // a board that was used for years has more columns than fit: those in use first, then the archive, empty ones last
  const used = new Set(f.cards.map(from));
  const last = (n: number) => (f.lists[n - 1]?.arch !== true ? 0 : used.has(n) ? 1 : 2);
  const kept = f.lists
    .map((_, i) => i + 1)
    .sort((a, b) => last(a) - last(b) || a - b)
    .slice(0, TK_MAX_LISTS)
    .sort((a, b) => a - b);
  const lists = kept
    .map((n) => f.lists[n - 1]!)
    .map((l) => ({
      name: short(l.name, TK_NAME_MAX, 'ไม่มีชื่อ'),
      color: hue(l.color),
      lim: Math.min(999, Math.max(0, Math.round(num(l.lim) ?? 0))),
      stage: TK_STAGES.find((x) => x === l.stage) ?? '',
      arch: l.arch === true,
    }));
  if (!lists.length) lists.push({ name: 'รอทำ', color: '', lim: 0, stage: '' as const, arch: false });
  const place = new Map(kept.map((n, i) => [n, i + 1]));
  // a card without a column here goes to the last one that is open, and out of sight when its own was in the archive
  const spare = lists.map((l) => l.arch).lastIndexOf(false) + 1 || lists.length;
  const away = (c: Raw) => f.lists.length > 0 && !place.has(from(c));
  const stored = (c: Raw) => c.arch === true || (away(c) && f.lists[from(c) - 1]?.arch === true);
  const labels = arr(f.labels)
    .slice(0, TK_MAX_LABELS)
    .map((l) => ({ name: short(l.name, TK_NAME_MAX), color: hue(l.color) || '#5b6472' }));
  const fields = arr(f.fields)
    .slice(0, TK_MAX_FIELDS)
    .map((x) => ({
      name: short(x.name, TK_NAME_MAX, 'ฟิลด์'),
      type: (['number', 'date', 'check', 'drop'].includes(str(x.type)) ? x.type : 'text') as TkFieldType,
      opts: [...new Set(strs(x.opts).map((o) => short(o, TK_NAME_MAX)))].filter(Boolean).slice(0, TK_MAX_OPTIONS),
      front: x.front === true,
    }));
  const sprints = arr(f.sprints)
    .slice(0, TK_MAX_SPRINTS)
    .map((s) => {
      const start = day(s.start);
      const end = day(s.end);
      const ended = num(s.ended);
      const { cards, done, pts, donePts, days } = obj(s.stat);
      const stat = {
        cards,
        done,
        pts,
        donePts,
        days: (Array.isArray(days) ? days : []).filter(
          (d) => Array.isArray(d) && day(d[0]) && num(d[1]) !== undefined && num(d[2]) !== undefined && d.length === 3,
        ),
      };
      return {
        name: short(s.name, TK_NAME_MAX, 'Sprint'),
        goal: first(lines(str(s.goal)).trim(), TK_GOAL_MAX),
        ...(start ? { start } : {}),
        ...(end ? { end } : {}),
        state: s.state === 'on' || s.state === 'done' ? s.state : 'plan',
        ...(ended === undefined ? {} : { ended: Math.max(0, Math.round(ended)) }),
        ...([cards, done, pts, donePts].every((x) => num(x) !== undefined) && stat.days.length <= 120 ? { stat } : {}),
      };
    });

  const card = (c: Raw): PlanCard => {
    const more: string[] = [];
    const title = oneLine(str(c.title)) || 'ไม่มีชื่อ';
    let desc = lines(str(c.desc)).trim();
    // nothing of a long title or description is lost: the title goes on in the description, that in the comments
    if (title.length > TK_TITLE_MAX) desc = `${title}\n\n${desc}`;
    const [head = '', ...rest] = pieces(desc, TK_DESC_MAX);
    more.push(...rest.flatMap((s) => pieces(`**รายละเอียด (ต่อ)**\n${s}`, TK_COMMENT_MAX)));
    const urls = arr(c.links).flatMap((l) => {
      const url = str(l.url).trim();
      const ok = url.length <= TK_URL_MAX && /^https?:\/\/[^\s\p{Cc}]+$/iu.test(url) && URL.canParse(url);
      const name = first(oneLine(str(l.name)), TK_TITLE_MAX);
      return ok ? [{ url, ...(name && name !== url ? { name } : {}) }] : [];
    });
    if (urls.length > TK_MAX_LINKS) {
      const list = urls.splice(TK_MAX_LINKS).map((l) => l.url);
      more.push(...pieces(`**ลิงก์ (ต่อ)**\n${list.join('\n')}`, TK_COMMENT_MAX));
    }
    const said = arr(c.comments)
      .map((m) => ({ by: str(m.by), at: num(m.at), text: lines(str(m.text)).trim() }))
      .filter((m) => m.text)
      .flatMap((m) => pieces(quoted(m.by, m.at, m.text), TK_COMMENT_MAX));
    const comments = [...more, ...said.slice(-(TK_MAX_COMMENTS - more.length))].slice(-TK_MAX_COMMENTS);
    const checks = arr(c.checks).flatMap((k) => {
      const name = short(k.title, TK_NAME_MAX, 'เช็กลิสต์');
      const items = arr(k.items).flatMap((i) => {
        const text = short(i.text, TK_TITLE_MAX);
        const who = person(i.who);
        const due = day(i.due);
        return text
          ? [{ text, ...(i.done === true ? { done: true } : {}), ...(who ? { who } : {}), ...(due ? { due } : {}) }]
          : [];
      });
      // a checklist that is too long goes on in another one
      const out = [{ title: name, items: items.splice(0, TK_MAX_ITEMS) }];
      while (items.length) out.push({ title: name, items: items.splice(0, TK_MAX_ITEMS) });
      return out;
    });
    if (checks.length > TK_MAX_CHECKS) cut++;
    files += Array.isArray(c.files) ? c.files.length : 0;
    const vals = (Array.isArray(c.vals) ? c.vals : []).flatMap((v): [number, string | number | boolean][] => {
      const n = Array.isArray(v) ? within(v[0], fields.length) : 0;
      const field = fields[n - 1];
      const x: unknown = Array.isArray(v) ? v[1] : undefined;
      if (!field) return [];
      if (field.type === 'number') return num(x) === undefined ? [] : [[n, x as number]];
      if (field.type === 'check') return x === true ? [[n, true]] : [];
      const text = short(x, TK_VALUE_MAX);
      const ok = field.type === 'date' ? realDay(text) : field.type === 'drop' ? field.opts.includes(text) : text;
      return ok ? [[n, text]] : [];
    });
    const cover = obj(c.cover);
    const pts = num(c.pts);
    const due = day(c.due);
    const at = num(c.at);
    const sprint = within(c.sprint, sprints.length);
    return {
      list: place.get(from(c)) ?? spare,
      title: title.length > TK_TITLE_MAX ? `${first(title, TK_TITLE_MAX - 1)}…` : title,
      ...(head ? { desc: head } : {}),
      labels: [
        ...new Set((Array.isArray(c.labels) ? c.labels : []).map((n) => within(n, labels.length)).filter(Boolean)),
      ],
      who: [...new Set(strs(c.who).map(person))].filter(Boolean).slice(0, 50),
      ...(day(c.start) ? { start: day(c.start)! } : {}),
      ...(due ? { due } : {}),
      ...(due && /^([01]\d|2[0-3]):[0-5]\d$/.test(str(c.time)) ? { time: str(c.time) } : {}),
      ...(TK_REMINDERS.includes(str(c.rem)) ? { rem: str(c.rem) } : {}),
      ...(TK_REPEATS.includes(str(c.rep)) ? { rep: str(c.rep) } : {}),
      ...(c.done === true ? { done: true } : {}),
      ...(num(c.doneAt) === undefined ? {} : { doneAt: Math.max(0, Math.round(num(c.doneAt)!)) }),
      ...(pts === undefined || pts < 0 ? {} : { pts: Math.min(TK_PTS_MAX, Math.round(pts * 2) / 2) }),
      ...(sprint ? { sprint } : {}),
      ...(/^#[0-9a-f]{3,8}$/i.test(str(cover.val))
        ? { cover: { val: str(cover.val), size: cover.size === 'full' ? 'full' : 'half' } }
        : {}),
      vals,
      checks: checks.slice(0, TK_MAX_CHECKS),
      links: urls,
      comments,
      ...(at === undefined ? {} : { at: Math.max(0, Math.round(at)) }),
      ...(num(c.last) === undefined ? {} : { last: Math.max(0, Math.round(num(c.last)!)) }),
      ...(c.tpl === true ? { tpl: true } : {}),
      ...(stored(c) ? { arch: true } : {}),
    };
  };
  const cards = f.cards.map(card);
  const placed = (x: Raw): Raw => ({
    ...x,
    ...('list' in x ? { list: place.get(Number(x.list)) } : {}),
    ...('to' in x ? { to: place.get(Number(x.to)) } : {}),
  });
  const rules = arr(f.rules)
    .slice(0, TK_MAX_RULES)
    .map((r) => ({
      name: short(r.name, TK_NAME_MAX, 'คำสั่ง'),
      trig: placed(obj(r.trig)),
      acts: arr(r.acts).map(placed),
      off: r.off === true,
    }));
  // whoever a rule gives cards to is matched with the house like everyone else
  for (const a of rules.flatMap((r) => r.acts)) if (str(a.uid).startsWith('@')) person(str(a.uid).slice(1));
  return {
    from: f.from,
    name: first(oneLine(str(f.name)), TK_NAME_MAX) || 'บอร์ดที่นำเข้า',
    desc: first(lines(str(f.desc)).trim(), TK_ABOUT_MAX),
    color: /^[#a-zA-Z0-9(),.%\s-]{0,120}$/.test(str(f.color)) ? str(f.color) : '',
    agile: f.agile === true,
    lists,
    labels,
    fields,
    sprints,
    rules,
    cards,
    people: [...people],
    files,
    cut,
    old: f.old === true,
    ...(f.cards.some(away)
      ? {
          over: {
            into: lists[spare - 1]!.name,
            cards: f.cards.filter(away).map((c) => ({ list: from(c), arch: stored(c) })),
          },
        }
      : {}),
  };
}

// ── Trello ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Trello names its colours; ours are close to them. The shades (`green_dark`) are the same colour here. */
const HUES: Record<string, string> = {
  green: '#2c9d6a',
  yellow: '#e8c33a',
  orange: '#e9a23b',
  red: '#e5484d',
  purple: '#9a62d6',
  blue: '#3a8fd8',
  sky: '#5bb5d6',
  lime: '#8fbf45',
  pink: '#d6458f',
  black: '#5b6472',
};
const hueOf = (x: unknown) => HUES[str(x).split('_')[0] ?? ''] ?? '';
const REMIND: Record<string, string> = {
  '-1': 'ไม่เตือน',
  0: 'ตอนครบกำหนด',
  10: 'ก่อน 10 นาที',
  60: 'ก่อน 1 ชม.',
  120: 'ก่อน 2 ชม.',
  2880: 'ก่อน 2 วัน',
};
/** A moment as the day and the time in Bangkok. */
function clock(iso: unknown): { day?: string; time?: string; ms?: number } {
  const ms = Date.parse(str(iso));
  if (!Number.isFinite(ms)) return {};
  return { day: dayOf(ms), time: new Date(ms + 7 * 3_600_000).toISOString().slice(11, 16), ms };
}
const byPlace = (xs: Raw[]) => [...xs].sort((a, b) => (num(a.pos) ?? 0) - (num(b.pos) ?? 0));

function trello(b: Raw): Found {
  const lists = byPlace(arr(b.lists));
  const listNo = new Map(lists.map((l, i) => [l.id, i + 1]));
  const labels = arr(b.labels);
  const labelNo = new Map(labels.map((l, i) => [l.id, i + 1]));
  const names = new Map(arr(b.members).map((m) => [m.id, str(m.fullName) || str(m.username)]));
  const group = (xs: Raw[], key: (x: Raw) => unknown) => {
    const by = new Map<unknown, Raw[]>();
    for (const x of xs) by.set(key(x), [...(by.get(key(x)) ?? []), x]);
    return by;
  };
  const checks = group(byPlace(arr(b.checklists)), (k) => k.idCard);
  const actions = arr(b.actions);
  const said = group(actions.filter((a) => a.type === 'commentCard').reverse(), (a) => obj(obj(a.data).card).id);
  const TYPES: Record<string, string> = { checkbox: 'check', list: 'drop' };
  const custom = byPlace(arr(b.customFields));
  const options = new Map(
    custom.flatMap((f) => arr(f.options).map((o): [unknown, string] => [o.id, str(obj(o.value).text)])),
  );
  const fieldNo = new Map(custom.map((f, i) => [f.id, i + 1]));
  const value = (x: Raw): unknown => {
    const v = obj(x.value);
    if (x.idValue) return options.get(x.idValue);
    if (v.number !== undefined) return Number(v.number);
    if (v.checked !== undefined) return str(v.checked) === 'true' || v.checked === true;
    return v.date === undefined ? v.text : clock(v.date).day;
  };
  const prefs = obj(b.prefs);
  return {
    from: 'trello',
    name: b.name,
    desc: b.desc,
    color: prefs.backgroundColor || prefs.backgroundTopColor,
    lists: lists.map((l) => ({ name: l.name, arch: l.closed, lim: l.softLimit, color: hueOf(l.color) })),
    labels: labels.map((l) => ({ name: l.name, color: hueOf(l.color) })),
    fields: custom.map((f) => ({
      name: f.name,
      type: TYPES[str(f.type)] ?? f.type,
      opts: byPlace(arr(f.options)).map((o) => str(obj(o.value).text)),
      front: obj(f.display).cardFront,
    })),
    cards: byPlace(arr(b.cards)).map((c) => {
      const due = clock(c.due);
      const files = arr(c.attachments);
      // an id of Trello begins with the second it was made
      const born = /^[0-9a-f]{24}$/i.test(str(c.id)) ? Number.parseInt(str(c.id).slice(0, 8), 16) : undefined;
      return {
        list: listNo.get(c.idList),
        title: c.name,
        desc: c.desc,
        labels: strs(c.idLabels).map((l) => labelNo.get(l)),
        who: strs(c.idMembers).map((m) => names.get(m)),
        start: clock(c.start).day,
        due: due.day,
        time: due.time,
        rem: c.due ? REMIND[str(c.dueReminder)] : '',
        done: c.dueComplete,
        doneAt: clock(c.dateCompleted).ms,
        cover: { val: hueOf(obj(c.cover).color), size: obj(c.cover).size === 'full' ? 'full' : 'half' },
        vals: arr(c.customFieldItems).map((x) => [fieldNo.get(x.idCustomField), value(x)]),
        checks: (checks.get(c.id) ?? []).map((k) => ({
          title: k.name,
          items: byPlace(arr(k.checkItems)).map((i) => ({
            text: i.name,
            done: i.state === 'complete',
            who: names.get(i.idMember),
            due: clock(i.due).day,
          })),
        })),
        // a card that is only an address is a link in Trello too; a file stays there, and what comes along is where it is
        links: [
          ...(/^https?:\/\/\S+$/i.test(str(c.name).trim()) ? [{ url: c.name }] : []),
          ...files.map((a) => ({ url: a.url, name: a.name })),
        ],
        files: files.filter((a) => a.isUpload === true),
        comments: (said.get(c.id) ?? []).map((a) => ({
          by: obj(a.memberCreator).fullName || obj(a.memberCreator).username,
          at: clock(a.date).ms,
          text: obj(a.data).text,
        })),
        at: born && born * 1000,
        last: clock(c.dateLastActivity).ms,
        tpl: c.isTemplate,
        arch: c.closed,
      };
    }),
    // Trello writes the last 1,000 things that happened on the board, comments among them
    old: actions.length >= 1000,
  };
}

// ── CSV ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The rows of a CSV: quotes, line breaks inside them, and `,` `;` or a tab between cells, whichever the first line has. */
export function csvRows(text: string): string[][] {
  const s = text.replace(/^\ufeff/, '');
  const head = s.replace(/"(?:[^"]|"")*"/g, '').split(/\r?\n/, 1)[0] ?? '';
  const sep = [',', ';', '\t'].sort((a, b) => head.split(b).length - head.split(a).length)[0]!;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (s[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"' && !cell) quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      rows.push([...row, cell]);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return (
    rows
      // the mark that kept a formula from running in a spreadsheet is not part of the text
      .map((r) => r.map((c) => c.trim().replace(/^'(?=[=+\-@\t\r\uff1d\uff0b\uff0d\uff20])/, '')))
      .filter((r) => r.some(Boolean))
  );
}

/** The names a column of a CSV may have, in our own export (first), in Trello's and in other tools'. */
const HEADS: Record<string, RegExp> = {
  list: /^(คอลัมน์|สถานะ|ลิสต์|list( name)?|status|column|section(\/column)?|state|stage)$/,
  title: /^(การ์ด|ชื่อ(การ์ด|งาน|เรื่อง)?|งาน|หัวข้อ|title|name|card( name| title)?|task( name)?|summary|subject)$/,
  desc: /^(รายละเอียด|คำอธิบาย|หมายเหตุ|(card )?desc(ription)?|notes?|details?)$/,
  labels: /^(ป้าย(กำกับ)?|แท็ก|ประเภท|labels?|tags?|issue type|type|category)$/,
  who: /^(ผู้รับผิดชอบ|คนรับผิดชอบ|คนทำ|สมาชิก|มอบหมาย(ให้)?|members?|assignees?|assigned( to)?|owner)$/,
  start: /^((วัน(ที่)?)?เริ่ม(ต้น)?|start( date)?)$/,
  due: /^((วัน)?ครบกำหนด|กำหนดส่ง|วันส่ง|due( date)?|deadline|end date)$/,
  time: /^(เวลา|(due )?time)$/,
  done: /^(เสร็จ(แล้ว)?|done|completed?|due complete)$/,
  doneAt: /^(วันที่เสร็จ|(date )?completed( at| on)?|done at)$/,
  pts: /^(แต้ม(งาน)?|(story )?points?|estimate)$/,
  sprint: /^(sprint|สปรินต์)$/,
  checks: /^(เช็กลิสต์|เช็คลิสต์|check ?lists?|sub-?tasks?)$/,
  links: /^(ลิงก์|links?|urls?|card url|attachment links)$/,
  at: /^(วันที่สร้าง|(date )?created( at| on)?)$/,
  arch: /^(อยู่ในคลัง|archived)$/,
  // known, and of no use on a new board
  skip: /^(จำนวน.*|.* count|.*\bid|board( name)?|last activity date)$/,
};
/** Yes, in the ways people and programs write it. */
const yes = (s: string) => /^(ใช่|เสร็จ(แล้ว)?|true|yes|y|x|1|done|completed?|✓|✔|☑)$/i.test(s);
/** A day out of a spreadsheet: 2026-12-31, 31/12/2026 or 31/12/2569, perhaps with a time after it. */
export function dayFrom(s: string): { day?: string; time?: string } {
  const time = /[T ](\d{1,2}):(\d\d)/.exec(s);
  const at = time ? { time: `${time[1]!.padStart(2, '0')}:${time[2]}` } : {};
  const make = (y: string, m: string, d: string) =>
    realDay(`${Number(y) > 2400 ? Number(y) - 543 : y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`);
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  const dmy = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/.exec(s);
  // the day first, as here; the month first only where nothing else can be meant
  const day = iso
    ? make(iso[1]!, iso[2]!, iso[3]!)
    : dmy && (make(dmy[3]!, dmy[2]!, dmy[1]!) ?? make(dmy[3]!, dmy[1]!, dmy[2]!));
  return day ? { day, ...at } : {};
}

function csv(text: string, name: string): Found {
  const rows = csvRows(text);
  const keyOf = (h: string) => Object.keys(HEADS).find((k) => HEADS[k]!.test(h.toLowerCase())) ?? '';
  let heads = rows[0] ?? [];
  let keys = heads.map(keyOf);
  // no line of names on top: the first column is the cards
  if (keys.some((k) => k && k !== 'skip')) rows.shift();
  else {
    heads = heads.map((_, i) => `คอลัมน์ ${i + 1}`);
    keys = heads.map((_, i) => (i ? '' : 'title'));
  }
  if (!keys.includes('title')) keys[Math.max(0, keys.indexOf(''))] = 'title';
  // the first column of a name counts; a second one is a column of its own
  keys = keys.map((k, i) => (k && k !== 'skip' && keys.indexOf(k) !== i ? '' : k));
  const own = heads.flatMap((h, i) => {
    const cells = rows.map((r) => r[i] ?? '').filter(Boolean);
    if (keys[i] || !cells.length) return [];
    const all = (f: (s: string) => boolean) => cells.every(f);
    const type = all((s) => /^-?\d+(\.\d+)?$/.test(s.replaceAll(',', '')))
      ? 'number'
      : all((s) => !!dayFrom(s).day)
        ? 'date'
        : all(yes)
          ? 'check'
          : 'text';
    return [{ i, name: h || `คอลัมน์ ${i + 1}`, type }];
  });
  const at = (key: string) => keys.indexOf(key);
  const cell = (r: string[], key: string) => (at(key) < 0 ? '' : (r[at(key)] ?? ''));
  const many = (s: string) => s.split(/\s*[,;\n]\s*/).filter(Boolean);
  const place = (names: string[], s: string) => {
    if (!names.includes(s)) names.push(s);
    return names.indexOf(s) + 1;
  };
  // without a column for the column, a finished row still goes where finished work is
  const lists = at('list') < 0 ? ['รอทำ', 'กำลังทำ', 'เสร็จแล้ว'] : [];
  const labels: string[] = [];
  const sprints: string[] = [];
  const cards = rows.map((r) => {
    const due = dayFrom(cell(r, 'due'));
    const done = yes(cell(r, 'done'));
    const sprint = cell(r, 'sprint');
    const born = dayFrom(cell(r, 'at')).day;
    const over = dayFrom(cell(r, 'doneAt')).day;
    const checks: { title: string; items: Raw[] }[] = [];
    for (const l of cell(r, 'checks').split('\n').filter(Boolean)) {
      const item = /^\[( |x)?\]\s*(.+)$/i.exec(l.trim());
      if (!item && l.trim().endsWith(':')) checks.push({ title: l.trim().slice(0, -1), items: [] });
      else {
        if (!checks.length) checks.push({ title: 'เช็กลิสต์', items: [] });
        checks.at(-1)!.items.push({ text: item ? item[2] : l, done: item?.[1]?.toLowerCase() === 'x' });
      }
    }
    return {
      list: at('list') < 0 ? (done ? 3 : 1) : place(lists, cell(r, 'list') || 'ไม่ระบุ'),
      title: cell(r, 'title'),
      desc: cell(r, 'desc'),
      // Trello writes the colour after the name: "Bug (red)"
      labels: many(cell(r, 'labels')).map((l) => place(labels, l)),
      who: many(cell(r, 'who')),
      start: dayFrom(cell(r, 'start')).day,
      due: due.day,
      time: due.time ?? cell(r, 'time').padStart(5, '0'),
      done,
      doneAt: over ? Date.parse(`${over}T05:00:00Z`) : undefined,
      pts: cell(r, 'pts') ? Number(cell(r, 'pts')) : undefined,
      sprint: sprint ? place(sprints, sprint) : undefined,
      checks,
      links: cell(r, 'links')
        .split(/[\s,]+/)
        .map((url) => ({ url })),
      vals: own.map((f, n) => {
        const x = r[f.i] ?? '';
        const of: Record<string, () => unknown> = {
          number: () => (x ? Number(x.replaceAll(',', '')) : undefined),
          date: () => dayFrom(x).day,
          check: () => yes(x),
        };
        return [n + 1, of[f.type] ? of[f.type]!() : x];
      }),
      at: born ? Date.parse(`${born}T05:00:00Z`) : undefined,
      arch: yes(cell(r, 'arch')),
    };
  });
  // a table has no colours of its own: red is for what hurries, the others take turns
  const { red, ...calm } = HUES;
  const turn = Object.values(calm);
  return {
    from: 'csv',
    name: name.replace(/\.[a-z]+$/i, '').replace(/ \d{4}-\d\d-\d\d( \(\d+\))?$/, ''),
    agile: sprints.length > 0,
    lists: lists.map((l) => ({ name: l })),
    labels: labels.map((l, i) => {
      const [, plain = l, hue = ''] = /^(.*?)\s*\((\w+)\)$/.exec(l) ?? [];
      if (hueOf(hue)) return { name: plain, color: hueOf(hue) };
      return { name: l, color: /ด่วน|สำคัญ|urgent|bug/i.test(l) ? red : turn[i % turn.length] };
    }),
    fields: own.map(({ name: field, type }) => ({ name: field, type })),
    sprints: sprints.map((s) => ({ name: s, state: 'plan' })),
    cards,
  };
}

/** The text of a file: UTF-8, UTF-16 with its mark, or the Thai that older Windows programs write. */
export function textOf(bytes: ArrayBuffer): string {
  const [a, b] = new Uint8Array(bytes.slice(0, 2));
  const as = (code: string, fatal = false) => new TextDecoder(code, { fatal }).decode(bytes);
  if (a === 0xff && b === 0xfe) return as('utf-16le');
  if (a === 0xfe && b === 0xff) return as('utf-16be');
  try {
    return as('utf-8', true);
  } catch {
    return as('windows-874');
  }
}

/** The board in a file, or null when it is no file that can be read. */
export function readBoard(text: string, name: string): Plan | null {
  if (/^[\ufeff\s]*[{[]/.test(text)) {
    let b: Raw;
    try {
      b = obj(JSON.parse(text.replace(/^\ufeff/, '')));
    } catch {
      return null;
    }
    if (b.format === 'tangwong.board')
      return tidy({ ...b, from: 'tangwong', lists: arr(b.lists), cards: arr(b.cards) });
    return Array.isArray(b.lists) && Array.isArray(b.cards) ? tidy(trello(b)) : null;
  }
  // a spreadsheet's own file, a picture or a page is not text of rows
  if (/^(PK|%PDF|\u0089PNG|<)/.test(text) || text.includes('\0')) return null;
  const f = csv(text, name);
  return f.cards.length ? tidy(f) : null;
}

// ── who is who, and what is sent ────────────────────────────────────────────────────────────────────────────────────

/** Names on the cards that are plainly someone of the house: the same name, or the only one that starts alike. */
export function matchPeople(names: string[], house: { uid: string; name: string }[]): Record<string, string> {
  const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '');
  const start = (s: string) => key(s.trim().split(/\s+/)[0] ?? '');
  const out: Record<string, string> = {};
  for (const n of names) {
    const same = house.filter((p) => key(p.name) === key(n));
    const near = house.filter((p) => start(p.name).length > 1 && start(p.name) === start(n));
    const hit = same.length ? same : near;
    out[n] = hit.length === 1 ? hit[0]!.uid : '';
  }
  return out;
}

export interface Choice {
  name: string;
  vis: 'members' | 'house';
  project?: number;
  /** The member of the house behind each name; '' = nobody. */
  who: Record<string, string>;
  archived: boolean;
  comments: boolean;
  /** Cards in columns for finished work are finished. */
  finish: boolean;
}

/** The columns that come along, by their place in the plan. One that stays behind keeps its cards there. */
const coming = (p: Plan, o: Choice) => p.lists.flatMap((l, i) => (l.arch && !o.archived ? [] : [i + 1]));
const uidOf = (o: Choice, name: string) => (Object.hasOwn(o.who, name) ? o.who[name] : '') ?? '';

/**
 * The rules of the plan for the new board. One loses what it does with a column, a label or a person that stays behind,
 * and goes when nothing is left of it. `lost` and `less` say how many went and how many do less than they did.
 */
export function rulesFor(p: Plan, o: Choice) {
  const kept = coming(p, o);
  const place = (n: unknown) => kept.indexOf(n as number) + 1;
  const there = (x: Raw) =>
    !['list', 'to', 'uid'].some((k) => k in x && !x[k]) && (!('label' in x) || !!p.labels[Number(x.label) - 1]);
  let less = 0;
  const rules = p.rules.flatMap((r) => {
    const trig = 'list' in r.trig ? { ...r.trig, list: place(r.trig.list) } : r.trig;
    const acts = r.acts
      .map((a) => ({
        ...a,
        ...('list' in a ? { list: place(a.list) } : {}),
        ...('to' in a ? { to: place(a.to) } : {}),
        ...(str(a.uid).startsWith('@') ? { uid: uidOf(o, str(a.uid).slice(1)) } : {}),
      }))
      .filter(there);
    if (!there(trig) || !acts.length) return [];
    if (acts.length < r.acts.length) less++;
    return [{ name: r.name, trig, acts, ...(r.off ? { off: true } : {}) }];
  });
  return { rules, lost: p.rules.length - rules.length, less };
}

/** What is sent for a new board: the plan as the person wants it. */
export function toImport(p: Plan, o: Choice) {
  const uid = (name: string) => uidOf(o, name);
  const some = <T>(xs: T[] | undefined, key: string) => (xs?.length ? { [key]: xs } : {});
  const kept = coming(p, o);
  const lists = kept.map((n) => {
    const l = p.lists[n - 1]!;
    const stage = l.stage || (o.finish && stageOf(l) === 'done' ? 'done' : '');
    return {
      name: l.name,
      ...(l.color ? { color: l.color } : {}),
      ...(l.lim ? { lim: l.lim } : {}),
      ...(stage ? { stage } : {}),
      ...(l.arch ? { arch: true } : {}),
    };
  });
  const place = (n: unknown) => kept.indexOf(n as number) + 1;
  const cards = p.cards
    .filter((c) => place(c.list) && (o.archived || !c.arch))
    .map(({ who, checks, comments, labels, links, vals, ...c }) => ({
      ...c,
      list: place(c.list),
      ...some(labels, 'labels'),
      ...some([...new Set((who ?? []).map(uid))].filter(Boolean), 'who'),
      ...some(vals, 'vals'),
      ...some(links, 'links'),
      ...some(o.comments ? comments : [], 'comments'),
      ...some(
        checks?.map((k) => ({
          title: k.title,
          items: k.items.map(({ who: w, ...i }) => ({ ...i, ...(w && uid(w) ? { who: uid(w) } : {}) })),
        })),
        'checks',
      ),
    }));
  return {
    from: p.from,
    name: o.name.trim() || p.name,
    vis: o.vis,
    ...(o.project ? { project: o.project } : {}),
    ...(p.desc ? { desc: p.desc } : {}),
    ...(p.color ? { color: p.color } : {}),
    ...(p.agile ? { agile: true } : {}),
    ...some([...new Set(p.people.map(uid))].filter(Boolean), 'members'),
    lists: lists.length ? lists : [{ name: 'รอทำ' }],
    ...some(p.labels, 'labels'),
    ...some(p.fields, 'fields'),
    ...some(p.sprints, 'sprints'),
    ...some(rulesFor(p, o).rules, 'rules'),
    cards,
  };
}
