import {
  isTkDay,
  TaskClientSchema,
  TK_ABOUT_MAX,
  TK_COMMENT_MAX,
  TK_DESC_MAX,
  TK_FIELD_TYPES,
  TK_GOAL_MAX,
  TK_MAX_CARDS_ACTIVE,
  TK_MAX_CARDS_HOUSE,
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
  TK_MEET_UID,
  TK_NAME_MAX,
  TK_PTS_MAX,
  TK_RULE_UID,
  TK_STAGES,
  TK_TITLE_MAX,
  TK_URL_MAX,
  TK_VALUE_MAX,
  type TkAct,
  type TkFieldValue,
  type TkTrigger,
} from '@tangwong/protocol';
import { dayOf, dueAt, reminderMinutes, TK_REMINDERS, TK_REPEATS } from '@tangwong/protocol/task-logic';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import * as v from 'valibot';
import { member, space } from './access';
import { type App, fail, limit } from './http';
import { spread } from './task-pos';
import { seesProject } from './task-projects';
import { addRule, rulesOf } from './task-rules';
import { ensureSprint, sprintFits, sprintsOf } from './task-sprints';
import { type BoardRow, type ListRow, parse, type TaskBoards } from './tasks';

/*
 * A board as a file, and a file as a new board (ADR 0050). Going out: JSON with everything a new board can be made
 * from, or CSV with one row a card for a spreadsheet. Coming in: the page has read the file (ours, one from Trello or a
 * CSV) on the person's own device and sends only what a board can hold; nothing is fetched from anywhere. In a file
 * columns, labels, fields and sprints are numbered from 1 by their place in it, and people are names, never ids.
 */

export type BoardFormat = 'json' | 'csv';
/** Marks our own JSON for the page that reads it back. */
const FORMAT = 'tangwong.board';
/** The most a page may send for one board, and how many rows it may become (cards, items, comments, links, …). */
export const IMPORT_BYTES = 6 * 1024 * 1024;
const IMPORT_ROWS = 40_000;
/** Cards read for one part of a file. */
const PART = 50;
/** A spreadsheet refuses a longer cell (32,767 characters). */
const CELL_MAX = 32_000;

// ── out ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

interface FileCard {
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
  done?: true;
  doneAt?: number;
  pts?: number;
  sprint?: number;
  cover?: { val: string; size: 'half' | 'full' };
  vals?: [number, TkFieldValue][];
  checks?: { title: string; items: { text: string; done?: true; who?: string; due?: string }[] }[];
  links?: { url: string; name?: string }[];
  comments?: { by: string; at: number; text: string }[];
  /** Names of the files on it. The files themselves stay in the house. */
  files?: string[];
  at: number;
  tpl?: true;
  arch?: true;
}

/** Everyone's name, two people with the same one told apart. */
function namesOf(t: TaskBoards): (uid: string) => string {
  const names = new Map([
    [TK_MEET_UID, 'ผู้ช่วยประชุม'],
    [TK_RULE_UID, 'ระบบอัตโนมัติ'],
  ]);
  const used = new Set(names.values());
  for (const r of t.sql.exec<{ uid: string; name: string }>(
    'SELECT uid, name FROM members UNION ALL SELECT uid, name FROM tk_former',
  )) {
    if (names.has(r.uid)) continue;
    let name = r.name;
    for (let n = 2; used.has(name); n++) name = `${r.name} (${n})`;
    used.add(name);
    names.set(r.uid, name);
  }
  return (uid) => names.get(uid) ?? 'อดีตสมาชิก';
}

/** Numbers from 1 by place. */
const places = (rows: { id: number }[]) => new Map(rows.map((r, i) => [r.id, i + 1]));

/**
 * A rule with its columns, labels and people changed by `to` (0 or '' = not there): into places for a file, or into the
 * ids of a new board. An action about something that is not there goes; null when nothing is left to do.
 */
function changed(
  { trig, acts }: { trig: TkTrigger; acts: TkAct[] },
  to: { list(n: number): number; label(n: number): number; who(uid: string): string },
): { trig: TkTrigger; acts: TkAct[] } | null {
  const when = { ...trig };
  if ('list' in when && when.list !== undefined) {
    when.list = to.list(when.list);
    if (!when.list) return null;
  }
  if (when.on === 'label') {
    when.label = to.label(when.label);
    if (!when.label) return null;
  }
  const cardless = when.on === 'board' || when.on === 'time';
  const doing = acts.flatMap((a): TkAct[] => {
    if (cardless && a.do !== 'add' && a.do !== 'sort' && a.do !== 'clear') return [];
    if (a.do === 'who') {
      const uid = a.uid === 'me' ? a.uid : to.who(a.uid);
      return uid ? [{ ...a, uid }] : [];
    }
    if (a.do === 'label') {
      const label = to.label(a.label);
      return label ? [{ ...a, label }] : [];
    }
    if (!('list' in a)) return [a];
    const list = to.list(a.list);
    if (!list) return [];
    if (a.do !== 'clear' || a.to === undefined) return [{ ...a, list }];
    const dest = to.list(a.to);
    return dest && dest !== list ? [{ ...a, list, to: dest }] : [];
  });
  return doing.length ? { trig: when, acts: doing } : null;
}

/** What a file says about the board itself, and how to turn ids into places. */
function boardPart(t: TaskBoards, b: BoardRow) {
  const name = namesOf(t);
  const lists = t.sql
    .exec<ListRow>('SELECT * FROM tk_lists WHERE board = ? ORDER BY arch IS NOT NULL, pos', b.id)
    .toArray();
  const labels = t.sql
    .exec<{ id: number; name: string; color: string }>(
      'SELECT id, name, color FROM tk_labels WHERE board = ? ORDER BY id',
      b.id,
    )
    .toArray();
  const fields = t.sql
    .exec<Parameters<TaskBoards['fieldRow']>[0]>('SELECT * FROM tk_fields WHERE board = ? ORDER BY pos', b.id)
    .toArray()
    .map((r) => t.fieldRow(r));
  const sprints = sprintsOf(t, b.id);
  const at = { list: places(lists), label: places(labels), field: places(fields), sprint: places(sprints) };
  const to = {
    list: (n: number) => at.list.get(n) ?? 0,
    label: (n: number) => at.label.get(n) ?? 0,
    // the '@' keeps a person called "me" apart from 'me', the one who set the rule off
    who: (uid: string) => `@${name(uid)}`,
  };
  return { name, lists, labels, fields, sprints, at, to };
}
type Part = ReturnType<typeof boardPart>;

/** A mention is an id in the text: in a file it is the name. */
const named = (p: Part, text: string) =>
  text.replace(/<@([A-Za-z0-9_]{1,64})>/g, (_, uid: string) => `@${p.name(uid)}`);

function cardsPart(t: TaskBoards, board: number, ids: number[], p: Part): FileCard[] {
  const scope = ids.map((_, n) => `?${n + 1}`).join(',');
  const rows = <T extends { card: number }>(query: string) => {
    const by = new Map<number, T[]>();
    for (const r of t.sql.exec<T & Record<string, SqlStorageValue>>(query.replace('IN ()', `IN (${scope})`), ...ids)) {
      const had = by.get(r.card);
      if (had) had.push(r);
      else by.set(r.card, [r]);
    }
    return (card: number) => by.get(card) ?? [];
  };
  const desc = rows<{ card: number; text: string }>('SELECT id AS card, descr AS text FROM tk_cards WHERE id IN ()');
  const checks = rows<{ card: number; id: number; title: string }>(
    'SELECT card, id, title FROM tk_checks WHERE card IN () ORDER BY pos',
  );
  const items = rows<{ card: number; chk: number; text: string; done: number; who: string; due: string }>(
    'SELECT card, chk, text, done, who, due FROM tk_items WHERE card IN () ORDER BY pos',
  );
  const links = rows<{ card: number; url: string; name: string }>(
    'SELECT card, url, name FROM tk_links WHERE card IN () ORDER BY id',
  );
  const files = rows<{ card: number; name: string }>('SELECT card, name FROM tk_files WHERE card IN () ORDER BY at');
  const said = rows<{ card: number; uid: string; text: string; at: number }>(
    'SELECT card, uid, text, at FROM tk_comments WHERE card IN () ORDER BY id',
  );
  const plain = (text: string) => named(p, text);
  // a card may have gone to another board since the file was begun
  const here = t.faces(ids).filter((c) => c.board === board);
  return here.map((c) => {
    const text = desc(c.id)[0]?.text ?? '';
    const vals = Object.entries(c.vals).flatMap(([f, x]): [number, TkFieldValue][] => {
      const n = p.at.field.get(Number(f));
      return n ? [[n, x]] : [];
    });
    const sprint = c.sprint && p.at.sprint.get(c.sprint);
    const full = {
      list: p.at.list.get(c.list) ?? 1,
      title: c.title,
      desc: plain(text),
      labels: c.lbs.flatMap((l) => p.at.label.get(l) ?? []),
      who: c.who.map(p.name),
      start: c.start,
      due: c.due,
      time: c.dueTime,
      rem: c.rem,
      rep: c.rep,
      done: c.done,
      doneAt: c.doneAt,
      sprint,
      cover: c.cover?.type === 'color' ? { val: c.cover.val, size: c.cover.size } : undefined,
      vals,
      checks: checks(c.id).map((k) => ({
        title: k.title,
        items: items(c.id)
          .filter((i) => i.chk === k.id)
          .map((i) => ({
            text: i.text,
            ...(i.done ? { done: true } : {}),
            ...(i.who ? { who: p.name(i.who) } : {}),
            ...(i.due ? { due: i.due } : {}),
          })),
      })),
      links: links(c.id).map((l) => ({ url: l.url, ...(l.name ? { name: l.name } : {}) })),
      comments: said(c.id).map((m) => ({ by: p.name(m.uid), at: m.at, text: plain(m.text) })),
      files: files(c.id).map((f) => f.name),
      last: c.active > c.created ? c.active : undefined,
      tpl: c.tpl,
      arch: c.arch !== undefined,
    };
    // only what the card has: most cards have little
    const has = Object.entries(full).filter(([, x]) => x && (!Array.isArray(x) || x.length));
    return { ...Object.fromEntries(has), at: c.created, ...(c.pts === undefined ? {} : { pts: c.pts }) } as FileCard;
  });
}

/**
 * One cell of a CSV. Text that a spreadsheet would run as a formula gets a quote mark in front and stays text (the
 * reader takes it off again); a number of ours is a number.
 */
export function csvCell(x: string | number): string {
  let s = String(x);
  if (typeof x === 'string' && /^[=+\-@\t\r\uff1d\uff0b\uff0d\uff20]/.test(s)) s = `'${s}`;
  if (s.length > CELL_MAX) s = `${s.slice(0, CELL_MAX)}…`;
  return /[",;\t\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

/** The columns of the CSV. `apps/web/src/ui/tasks/tools/read.ts` knows them by these names. */
const CSV_HEAD = [
  'คอลัมน์',
  'การ์ด',
  'รายละเอียด',
  'ป้าย',
  'ผู้รับผิดชอบ',
  'วันเริ่ม',
  'วันครบกำหนด',
  'เวลา',
  'เสร็จแล้ว',
  'วันที่เสร็จ',
  'แต้ม',
  'Sprint',
  'เช็กลิสต์',
  'ลิงก์',
  'จำนวนความคิดเห็น',
  'วันที่สร้าง',
  'อยู่ในคลัง',
];
const YES = 'ใช่';

function csvRow(c: FileCard, p: Part): string {
  const vals = new Map(c.vals);
  const cells: (string | number)[] = [
    p.lists[c.list - 1]?.name ?? '',
    c.title,
    c.desc ?? '',
    (c.labels ?? []).map((n) => p.labels[n - 1]?.name || p.labels[n - 1]?.color).join(', '),
    (c.who ?? []).join(', '),
    c.start ?? '',
    c.due ?? '',
    c.time ?? '',
    c.done ? YES : '',
    c.doneAt ? dayOf(c.doneAt) : '',
    c.pts ?? '',
    (c.sprint && p.sprints[c.sprint - 1]?.name) || '',
    (c.checks ?? [])
      .flatMap((k) => [`${k.title}:`, ...k.items.map((i) => `${i.done ? '[x]' : '[ ]'} ${i.text}`)])
      .join('\n'),
    (c.links ?? []).map((l) => l.url).join('\n'),
    c.comments?.length ?? 0,
    dayOf(c.at),
    c.arch ? YES : '',
    ...p.fields.map((_, i) => {
      const x = vals.get(i + 1);
      return x === undefined || x === false ? '' : x === true ? YES : x;
    }),
  ];
  return `${cells.map(csvCell).join(',')}\r\n`;
}

/** The file, some cards at a time: a big board is too much for one message to the Worker. */
export function* boardFile(t: TaskBoards, b: BoardRow, format: BoardFormat): Generator<string> {
  const p = boardPart(t, b);
  // template cards are for making cards, not work: only a file to make a board from has them
  const ids = t.sql
    .exec<{ id: number }>(
      `SELECT c.id FROM tk_cards c JOIN tk_lists l ON l.id = c.list
       WHERE c.board = ? AND c.mirror IS NULL ${format === 'csv' ? 'AND c.tpl = 0' : ''} ORDER BY l.arch IS NOT NULL, l.pos, c.arch IS NOT NULL, c.pos, c.id`,
      b.id,
    )
    .toArray()
    .map((r) => r.id);
  if (format === 'csv') {
    // the mark in front tells a spreadsheet that this is UTF-8, or Thai comes out broken
    yield `\ufeff${[...CSV_HEAD, ...p.fields.map((f) => f.name)].map(csvCell).join(',')}\r\n`;
  } else {
    const board = {
      format: FORMAT,
      v: 1,
      made: new Date(t.h.now()).toISOString(),
      name: b.name,
      desc: b.descr,
      color: b.color,
      agile: !!b.agile,
      lists: p.lists.map((l) => ({
        name: l.name,
        ...(l.color ? { color: l.color } : {}),
        ...(l.lim ? { lim: l.lim } : {}),
        ...(l.stage ? { stage: l.stage } : {}),
        ...(l.arch ? { arch: true } : {}),
      })),
      labels: p.labels.map(({ name, color }) => ({ name, color })),
      fields: p.fields.map(({ name, type, opts, front }) => ({ name, type, opts, front })),
      sprints: p.sprints.map(({ id: _, board: __, past: ___, ...s }) => s),
      rules: rulesOf(t, b.id).flatMap((r) => {
        const as = changed(r, p.to);
        if (!as) return [];
        // people are names in a file, in the words of a rule too
        const acts = as.acts.map((a) => (a.do === 'comment' ? { ...a, text: named(p, a.text).slice(0, 500) } : a));
        return [{ name: r.name, ...as, acts, ...(r.off ? { off: true } : {}) }];
      }),
    };
    yield `${JSON.stringify(board).slice(0, -1)},"cards":[`;
  }
  for (let i = 0; i < ids.length; i += PART) {
    const cards = cardsPart(t, b.id, ids.slice(i, i + PART), p);
    yield format === 'csv'
      ? cards.map((c) => csvRow(c, p)).join('')
      : `${i ? ',' : ''}\n${cards.map((c) => JSON.stringify(c)).join(',\n')}`;
  }
  if (format === 'json') yield '\n]}\n';
}

/** For who may see the board: its file, read as it is sent, and a name for it. */
export function exportBoard(t: TaskBoards, uid: string, board: number, format: BoardFormat) {
  const b = t.board(board);
  if (!b || !t.sees(b, uid)) return null;
  const parts = boardFile(t, b, format);
  const text = new TextEncoder();
  const body = new ReadableStream({
    type: 'bytes',
    pull(to) {
      // a slow download may outlast the right to see the board
      const now = t.board(board);
      if (!now || !t.sees(now, uid)) return to.error(new Error('tk_not_found'));
      const next = parts.next();
      if (!next.done) return to.enqueue(text.encode(next.value));
      to.close();
      // whoever waits with a buffer of their own is told that nothing more comes
      to.byobRequest?.respond(0);
    },
  });
  const name = b.name.replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ').trim() || 'board';
  return { name: `${name} ${dayOf(t.h.now())}.${format}`, body };
}

// ── in ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

const line = (max: number, min = 1) =>
  v.pipe(v.string(), v.trim(), v.minLength(min), v.maxLength(max), v.regex(/^[^\p{Cc}]*$/u));
const text = (max: number) => v.pipe(v.string(), v.maxLength(max), v.regex(/^(?:[^\p{Cc}]|[\n\r\t])*$/u));
const list = <T extends v.GenericSchema>(of: T, max: number) => v.optional(v.pipe(v.array(of), v.maxLength(max)));
const whole = (min: number, max: number) => v.pipe(v.number(), v.integer(), v.minValue(min), v.maxValue(max));
const id = whole(1, Number.MAX_SAFE_INTEGER);
const time = whole(0, 8_640_000_000_000_000);
const uids = v.pipe(v.string(), v.minLength(1), v.maxLength(64));
const day = v.pipe(v.string(), v.check(isTkDay));
const flag = v.optional(v.boolean());
const css = v.pipe(v.string(), v.maxLength(120), v.regex(/^[#a-zA-Z0-9(),.%\s-]*$/));

export const BoardImportSchema = v.object({
  name: line(TK_NAME_MAX),
  /** Where the file came from, for the history. */
  from: v.picklist(['trello', 'tangwong', 'csv']),
  desc: v.optional(text(TK_ABOUT_MAX)),
  color: v.optional(css),
  vis: v.optional(v.picklist(['members', 'house'])),
  project: v.optional(id),
  agile: flag,
  /** Members of the house who join the board: the only ones a card may name. */
  members: list(uids, 200),
  lists: v.pipe(
    v.array(
      v.object({
        name: line(TK_NAME_MAX),
        color: v.optional(v.pipe(v.string(), v.regex(/^(?:#[0-9a-fA-F]{6})?$/))),
        lim: v.optional(whole(0, 999)),
        stage: v.optional(v.picklist(TK_STAGES)),
        arch: flag,
      }),
    ),
    v.minLength(1),
    v.maxLength(TK_MAX_LISTS),
  ),
  labels: list(v.object({ name: line(TK_NAME_MAX, 0), color: css }), TK_MAX_LABELS),
  fields: list(
    v.object({
      name: line(TK_NAME_MAX),
      type: v.picklist(TK_FIELD_TYPES),
      opts: list(line(TK_NAME_MAX), TK_MAX_OPTIONS),
      front: flag,
    }),
    TK_MAX_FIELDS,
  ),
  sprints: list(
    v.object({
      name: line(TK_NAME_MAX),
      goal: v.optional(text(TK_GOAL_MAX)),
      start: v.optional(day),
      end: v.optional(day),
      state: v.picklist(['plan', 'on', 'done']),
      ended: v.optional(time),
      stat: v.optional(
        v.object({
          cards: v.number(),
          done: v.number(),
          pts: v.number(),
          donePts: v.number(),
          days: v.pipe(v.array(v.tuple([day, v.number(), v.number()])), v.maxLength(120)),
        }),
      ),
    }),
    TK_MAX_SPRINTS,
  ),
  /** Checked again as the message that makes one, once their places have become ids. */
  rules: list(
    v.object({ name: line(TK_NAME_MAX), trig: v.looseObject({}), acts: v.array(v.looseObject({})), off: flag }),
    TK_MAX_RULES,
  ),
  cards: v.pipe(
    v.array(
      v.object({
        list: whole(1, TK_MAX_LISTS),
        title: line(TK_TITLE_MAX),
        desc: v.optional(text(TK_DESC_MAX)),
        labels: list(whole(1, TK_MAX_LABELS), TK_MAX_LABELS),
        who: list(uids, 50),
        start: v.optional(day),
        due: v.optional(day),
        time: v.optional(v.pipe(v.string(), v.regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/))),
        rem: v.optional(v.picklist(TK_REMINDERS)),
        rep: v.optional(v.picklist(TK_REPEATS)),
        done: flag,
        doneAt: v.optional(time),
        pts: v.optional(v.pipe(v.number(), v.minValue(0), v.maxValue(TK_PTS_MAX), v.multipleOf(0.5))),
        sprint: v.optional(whole(1, TK_MAX_SPRINTS)),
        cover: v.optional(
          v.object({ val: v.pipe(v.string(), v.regex(/^#[0-9a-fA-F]{3,8}$/)), size: v.picklist(['half', 'full']) }),
        ),
        vals: list(
          v.tuple([
            whole(1, TK_MAX_FIELDS),
            v.union([v.pipe(v.string(), v.maxLength(TK_VALUE_MAX)), v.pipe(v.number(), v.finite()), v.boolean()]),
          ]),
          TK_MAX_FIELDS,
        ),
        checks: list(
          v.object({
            title: line(TK_NAME_MAX),
            items: v.pipe(
              v.array(v.object({ text: line(TK_TITLE_MAX), done: flag, who: v.optional(uids), due: v.optional(day) })),
              v.maxLength(TK_MAX_ITEMS),
            ),
          }),
          TK_MAX_CHECKS,
        ),
        links: list(
          v.object({
            url: v.pipe(
              v.string(),
              v.trim(),
              v.maxLength(TK_URL_MAX),
              v.regex(/^https?:\/\/[^\s\p{Cc}]+$/iu),
              v.check((s) => URL.canParse(s)),
            ),
            name: v.optional(line(TK_TITLE_MAX)),
          }),
          TK_MAX_LINKS,
        ),
        /** What was said, each with who said it and when in the text: it is the importer who puts it here. */
        comments: list(v.pipe(text(TK_COMMENT_MAX), v.trim(), v.minLength(1)), TK_MAX_COMMENTS),
        /** When it was made, and when somebody last did something with it. */
        at: v.optional(time),
        last: v.optional(time),
        tpl: flag,
        arch: flag,
      }),
    ),
    v.maxLength(TK_MAX_CARDS_HOUSE),
  ),
});
export type BoardImport = v.InferOutput<typeof BoardImportSchema>;

/** May a field of this type hold this. */
const fits = (type: string, opts: string[], x: TkFieldValue) =>
  type === 'number'
    ? typeof x === 'number'
    : type === 'check'
      ? typeof x === 'boolean'
      : typeof x === 'string' && (type === 'text' || (type === 'drop' ? opts.includes(x) : isTkDay(x)));

/** Make a board of it, whole or not at all. The one who imports is its admin and the author of everything on it. */
export function importBoard(t: TaskBoards, uid: string, d: BoardImport): { id: number } | { code: string } {
  // biome-ignore lint/complexity/useLiteralKeys: the check that `tk.board.add` makes, private to the class
  const full = t['noBoardRoom'](uid);
  // three limits, and something else to do about each of them: close a board, take less along, tidy up the house
  if (full) return { code: full === 'tk_limit' ? 'tk_boards_full' : full };
  if (d.project !== undefined && !seesProject(t, uid, d.project)) return { code: 'tk_bad_target' };
  if (d.cards.some((c) => c.list > d.lists.length)) return { code: 'tk_bad_target' };
  const live = d.cards.filter((c) => !c.arch && !c.tpl).length;
  const rows = d.cards.reduce(
    (n, c) =>
      n +
      1 +
      (c.labels?.length ?? 0) +
      (c.who?.length ?? 0) +
      (c.vals?.length ?? 0) +
      (c.links?.length ?? 0) +
      (c.comments?.length ?? 0) +
      (c.checks ?? []).reduce((m, k) => m + 1 + k.items.length, 0),
    0,
  );
  if (live > TK_MAX_CARDS_ACTIVE || rows > IMPORT_ROWS) return { code: 'board_too_large' };
  if (t.count('SELECT COUNT(*) AS n FROM tk_cards') + d.cards.length > TK_MAX_CARDS_HOUSE) return { code: 'tk_limit' };
  const id = t.h.tx(() => fill(t, uid, d));
  t.refreshLists();
  t.h.wake();
  return { id };
}

function fill(t: TaskBoards, uid: string, d: BoardImport): number {
  const now = t.h.now();
  const insert = (query: string, ...p: (string | number | null)[]) =>
    t.sql.exec<{ id: number }>(`${query} RETURNING id`, ...p).one().id;
  const board = insert(
    'INSERT INTO tk_boards(name, color, vis, descr, project, agile, by, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    d.name,
    d.color ?? '',
    d.vis ?? 'members',
    d.desc ?? '',
    d.project ?? null,
    d.agile ? 1 : 0,
    uid,
    now,
  );
  const people = new Set([uid, ...(d.members ?? []).filter((u) => t.h.isMember(u))]);
  for (const u of people)
    t.sql.exec(
      'INSERT INTO tk_members(board, uid, role, at) VALUES (?, ?, ?, ?)',
      board,
      u,
      u === uid ? 'admin' : 'member',
      now,
    );
  t.log(board, null, uid, 'board.add', { from: d.from, cards: d.cards.length });

  const listKeys = spread(d.lists.length);
  const lists = d.lists.map((l, i) => t.addList(board, l.name, listKeys[i]!, l));
  for (const [i, l] of d.lists.entries())
    if (l.arch) t.sql.exec('UPDATE tk_lists SET arch = ? WHERE id = ?', now, lists[i]!);
  const labels = (d.labels ?? []).map((l) => t.addLabel(board, l.name, l.color));
  const fieldKeys = spread(d.fields?.length ?? 0);
  const fields = (d.fields ?? []).map((f, i) => {
    const opts = f.type === 'drop' ? [...new Set(f.opts ?? [])] : [];
    const id = insert(
      'INSERT INTO tk_fields(board, name, type, opts, front, pos) VALUES (?, ?, ?, ?, ?, ?)',
      board,
      f.name,
      f.type,
      JSON.stringify(opts),
      f.front ? 1 : 0,
      fieldKeys[i]!,
    );
    return { id, type: f.type, opts };
  });
  let running = false;
  const sprints = (d.sprints ?? []).map((s) => {
    // one runs at a time
    const state = s.state === 'on' && running ? 'plan' : s.state;
    running ||= state === 'on';
    const start = s.start ?? '';
    const end = s.end && s.end >= start && sprintFits(start, s.end) ? s.end : '';
    const ended = Math.min(s.ended ?? now, now);
    return insert(
      'INSERT INTO tk_sprints(board, name, goal, start, fin, state, began, ended, stat, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      board,
      s.name,
      s.goal ?? '',
      start,
      end,
      state,
      state === 'plan' ? null : (dueAt(start, '00:00') ?? ended),
      state === 'done' ? ended : null,
      state === 'done' && s.stat ? JSON.stringify(s.stat) : '',
      now,
    );
  });

  // keys by column, so the cards of each keep the order they have in the file
  const inList = new Map<number, number>();
  for (const c of d.cards) inList.set(c.list, (inList.get(c.list) ?? 0) + 1);
  const keys = new Map([...inList].map(([n, count]) => [n, spread(count).values()]));
  const known = (u: string | undefined) => (u && people.has(u) ? u : '');
  for (const c of d.cards) {
    const at = Math.min(c.at ?? now, now);
    const last = Math.min(Math.max(c.last ?? at, at), now);
    const arch = c.arch && !c.tpl;
    const card = insert(
      `INSERT INTO tk_cards(board, list, title, descr, pos, start, due, due_time, rem, rep, done, done_at, cover, tpl, arch,
         by, created, active, pts, sprint) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      board,
      lists[c.list - 1]!,
      c.title,
      c.desc ?? '',
      keys.get(c.list)!.next().value!,
      c.start ?? '',
      c.due ?? '',
      c.due ? (c.time ?? '') : '',
      c.rem ?? '',
      c.rep ?? '',
      c.done ? 1 : 0,
      c.done ? Math.min(c.doneAt ?? last, now) : null,
      c.cover ? JSON.stringify({ type: 'color', ...c.cover }) : '',
      c.tpl ? 1 : 0,
      arch ? now : null,
      uid,
      at,
      last,
      c.pts ?? null,
      (!c.tpl && c.sprint && sprints[c.sprint - 1]) || null,
    );
    for (const l of new Set(c.labels))
      if (labels[l - 1])
        t.sql.exec('INSERT INTO tk_card_labels(card, label) VALUES (?, ?)', card, labels[l - 1] as number);
    const who = [...new Set(c.who)].filter(known);
    for (const u of who) t.sql.exec('INSERT INTO tk_card_members(card, uid) VALUES (?, ?)', card, u);
    for (const [n, x] of c.vals ?? []) {
      const f = fields[n - 1];
      if (f && fits(f.type, f.opts, x))
        t.sql.exec(
          'INSERT OR REPLACE INTO tk_values(card, field, val) VALUES (?, ?, ?)',
          card,
          f.id,
          JSON.stringify(x),
        );
    }
    const checkKeys = spread(c.checks?.length ?? 0);
    for (const [i, k] of (c.checks ?? []).entries()) {
      const chk = insert('INSERT INTO tk_checks(card, title, pos) VALUES (?, ?, ?)', card, k.title, checkKeys[i]!);
      const itemKeys = spread(k.items.length);
      for (const [j, x] of k.items.entries()) {
        const item = insert(
          'INSERT INTO tk_items(chk, card, text, done, who, due, pos) VALUES (?, ?, ?, ?, ?, ?, ?)',
          chk,
          card,
          x.text,
          x.done ? 1 : 0,
          known(x.who),
          x.due ?? '',
          itemKeys[j]!,
        );
        if (x.due && !x.done) hush(t, [known(x.who)], `due:i:${item}:${x.due}`, dueAt(x.due), 1440);
      }
    }
    for (const l of c.links ?? [])
      t.sql.exec(
        'INSERT INTO tk_links(card, url, name, uid, at) VALUES (?, ?, ?, ?, ?)',
        card,
        l.url,
        l.name ?? '',
        uid,
        now,
      );
    for (const said of c.comments ?? [])
      t.sql.exec('INSERT INTO tk_comments(card, uid, text, at) VALUES (?, ?, ?, ?)', card, uid, said, now);
    if (c.due && !c.done) {
      const time = c.time ?? '';
      const ahead = reminderMinutes(c.rem);
      const key = `due:c:${card}:${c.due}${time}${ahead === 1440 ? '' : `:${ahead}`}`;
      if (ahead !== null) hush(t, who, key, dueAt(c.due, time), ahead);
    }
  }
  // a card in a column for finished work is finished, however it came there
  t.finishIn(lists);
  for (const r of d.rules ?? []) {
    const asked = v.safeParse(TaskClientSchema, { v: 1, t: 'tk.rule.add', board, ...r });
    if (!asked.success || asked.output.t !== 'tk.rule.add') continue;
    const as = changed(asked.output, {
      // one about a column in the archive comes along and waits for it, as it did where it came from
      list: (n) => lists[n - 1] ?? 0,
      label: (n) => labels[n - 1] ?? 0,
      who: known,
    });
    if (!as) continue;
    addRule(t, { board, name: r.name, ...as, by: uid, ...(r.off ? { off: true } : {}) });
  }
  if (d.agile) ensureSprint(t, board);
  return board;
}

/** A reminder that is due already counts as sent: a board full of old dates must not ring everyone's bell at once. */
function hush(t: TaskBoards, who: string[], key: string, at: number | null, ahead: number) {
  const now = t.h.now();
  if (at === null || at - ahead * 60_000 > now) return;
  for (const u of who) if (u) t.sql.exec('INSERT OR REPLACE INTO tk_sent(key, at) VALUES (?, ?)', `${u}:${key}`, now);
}

// ── the routes ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** `GET /api/houses/:id/tasks/boards/:board/export?format=csv|json`, for who may open the board. */
export async function exportRoute(c: Context<App>) {
  const { s, id } = await member(c);
  const board = Number(c.req.param('board'));
  const format = v.safeParse(v.picklist(['json', 'csv']), c.req.query('format'));
  if (!format.success) throw fail(400, 'bad_format');
  await limit(c, 'task-export');
  const file = Number.isSafeInteger(board) ? await space(c, id).taskExport(s.uid, board, format.output) : null;
  if (!file) throw fail(404, 'tk_not_found');
  const name = encodeURIComponent(file.name).replace(/['()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16)}`);
  return new Response(file.body, {
    headers: {
      'Content-Type': format.output === 'csv' ? 'text/csv; charset=utf-8' : 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename*=UTF-8''${name}`,
    },
  });
}

/** Make a board from what the page read out of a file: JSON, in the raw body that uploads have (`?import`). */
export async function importRoute(c: Context<App>) {
  const { s, id } = await member(c);
  const no = (code: string) =>
    code === 'board_too_large'
      ? new HTTPException(413, { message: code })
      : fail(code === 'tk_limit' || code === 'tk_boards_full' ? 409 : 403, code);
  if (Number(c.req.header('Content-Length') ?? 0) > IMPORT_BYTES) throw no('board_too_large');
  const bytes = await c.req.arrayBuffer();
  if (bytes.byteLength > IMPORT_BYTES) throw no('board_too_large');
  const d = v.safeParse(BoardImportSchema, parse<unknown>(new TextDecoder().decode(bytes), null));
  if (!d.success) throw fail(400, 'bad_board');
  const made = await space(c, id).taskImport(s.uid, d.output);
  if ('code' in made) throw no(made.code);
  return c.json({ board: made.id }, 201);
}
