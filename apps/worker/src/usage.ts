import type { NetReport } from '@tangwong/protocol';
import { NET_KINDS, NET_PATHS } from '@tangwong/protocol';
import { thaiHour, thaiMidnight } from './bangkok';
import { scratchView, wasm } from './wasm';

export { thaiHour, thaiMidnight };

/**
 * Per-person daily usage in one house, for the operator's monitor (ADR 0028). The house writes to its own SQLite only,
 * synchronously and without any call out. What a socket does is counted on the socket itself (a Tally) and written every
 * USAGE_FLUSH_MS, when the socket goes and before a reading: rows written are what storage costs, not rows kept.
 * Values are counts, seconds or bytes by Thai day; no text, positions or who-talked-to-whom.
 */
export const USAGE_KEEP_DAYS = 90;
const DAY = 86_400_000;
/** A person who comes back this soon after their last tab closed continues the same visit (a reload, a network blip). */
export const RESUME_MS = 2 * 60_000;
/** The house alarm writes open spans and tallies out when the first of them is this old: a restart loses no more. */
export const USAGE_FLUSH_MS = 5 * 60_000;

export const USAGE_SCHEMA = `CREATE TABLE IF NOT EXISTS usage_days(uid TEXT NOT NULL, day INTEGER NOT NULL, key TEXT NOT NULL, value INTEGER NOT NULL, PRIMARY KEY(uid,day,key)) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS usage_days_day ON usage_days(day);
      CREATE TABLE IF NOT EXISTS usage_live(uid TEXT PRIMARY KEY, at INTEGER NOT NULL, open INTEGER NOT NULL);`;

/** Message types that count as using a feature, and the feature they count for. High-rate messages are left out. */
export const FEATURES: Record<string, string> = {
  chat: 'chat',
  dm: 'dm',
  'ch.add': 'channel',
  say: 'say',
  'note.add': 'note',
  'note.comment.add': 'note',
  'event.add': 'event',
  'event.rsvp': 'rsvp',
  'journal.pin': 'board',
  'journal.thank': 'board',
  'decor.add': 'decor',
  'decor.move': 'decor',
  'decor.set': 'decor',
  'decor.del': 'decor',
  'decor.delMany': 'decor',
  'decor.undo': 'decor',
  'music.add': 'music',
  'mt.start': 'meeting',
  'mt.chat': 'meeting-chat',
  'mt.hand': 'hand',
  'mt.add': 'agenda',
  'desk.sit': 'desk',
  'room.own': 'room',
  'room.knock': 'knock',
  knock: 'knock',
  poke: 'poke',
  emote: 'emote',
  throw: 'throw',
  'wb.stroke': 'whiteboard',
  'grp.invite': 'group',
  'msg.rx': 'react',
  'msg.pin': 'pin',
  'msg.save': 'save',
  search: 'search',
  'dg.join': 'drawguess',
};

function increment(sql: SqlStorage, uid: string, day: number, key: string, value: number) {
  sql.exec(
    'INSERT INTO usage_days VALUES (?,?,?,?) ON CONFLICT(uid,day,key) DO UPDATE SET value=value+excluded.value',
    uid,
    day,
    key,
    value,
  );
}

/** Add to this person's values for the day of `at`. Values that are not positive whole numbers are skipped. */
export function addUsage(sql: SqlStorage, uid: string, at: number, values: Record<string, number>) {
  const day = thaiMidnight(at);
  for (const [key, value] of Object.entries(values)) {
    if (Number.isSafeInteger(value) && value > 0) increment(sql, uid, day, key, value);
  }
}

/** What a socket has counted and not written yet: counts, seconds and bytes by key, all on the Thai day of the first. */
export interface Tally {
  /** When the first of it began. */
  at: number;
  n: Record<string, number>;
}

/** Add the values that are positive whole numbers. */
export function addTally(tally: Tally, values: Record<string, number>) {
  for (const [key, value] of Object.entries(values))
    if (Number.isSafeInteger(value) && value > 0) tally.n[key] = (tally.n[key] ?? 0) + value;
}

/** Add one person's values to the house-wide counters: seconds of media, and traffic by path. */
export function houseTotals(
  values: Record<string, number>,
  totals = { micSec: 0, camSec: 0, shareSec: 0, netP2p: 0, netTurn: 0, netSfu: 0 },
) {
  for (const [key, value] of Object.entries(values)) {
    if (key === 'mic') totals.micSec += value;
    else if (key === 'cam') totals.camSec += value;
    else if (key === 'share') totals.shareSec += value;
    else if (key.startsWith('n.p2p.')) totals.netP2p += value;
    else if (key.startsWith('n.turn.')) totals.netTurn += value;
    else if (key.startsWith('n.sfu.')) totals.netSfu += value;
  }
  return totals;
}

/** Split into Thai days once per span. The synchronous SQLite upserts never re-enter Wasm. */
export function addSpan(sql: SqlStorage, uid: string, from: number, to: number, keys: string[]) {
  if (!keys.length) return;
  const unique = keys.length > 1 ? new Set(keys) : keys;
  let start = from;
  while (start < to) {
    const n = wasm.usage_days(start, to);
    if (!n) return;
    const buf = scratchView();
    let day = buf.getFloat64(0, true);
    for (let i = 0; i < n; i++, day += DAY) {
      const seconds = buf.getUint32(8 + i * 4, true);
      if (seconds) for (const key of unique) increment(sql, uid, day, key, seconds);
    }
    if (day <= start) return;
    start = day;
  }
}

export type UsageSpan = { uid: string; from: number; keys: string[]; flags: number };

/**
 * Write a whole house at once: every open span, split into Thai days, and what the sockets tallied. One row for each
 * person, day and key, however many of a person's tabs, spans and counts it adds up. The keys of a span come from
 * usageKeys and are unique.
 */
export function addSpans(sql: SqlStorage, spans: UsageSpan[], now: number, tallies: ({ uid: string } & Tally)[] = []) {
  const rows = new Map<string, [uid: string, day: number, key: string, value: number]>();
  const add = (uid: string, day: number, key: string, value: number) => {
    const id = `${day} ${key} ${uid}`;
    const row = rows.get(id);
    if (row) row[3] += value;
    else rows.set(id, [uid, day, key, value]);
  };
  const media = splitSpans(sql, spans, now, add);
  for (const { uid, at, n } of tallies) {
    const day = thaiMidnight(at);
    for (const [key, value] of Object.entries(n)) add(uid, day, key, value);
  }
  for (const row of rows.values()) increment(sql, ...row);
  return media;
}

function splitSpans(
  sql: SqlStorage,
  spans: UsageSpan[],
  now: number,
  add: (uid: string, day: number, key: string, value: number) => void,
) {
  const n = spans.length;
  if (!n) return { micSec: 0, camSec: 0, shareSec: 0 };
  const view = scratchView();
  if (n <= 127) {
    for (let i = 0; i < n; i++) {
      const span = spans[i]!;
      view.setFloat64(i * 9, span.from, true);
      view.setUint8(i * 9 + 8, span.flags);
    }
    if (wasm.usage_batch(n, now) === 0) {
      const tail = n * 8;
      const day = view.getFloat64(tail, true);
      // No Wasm calls until all results have been consumed.
      for (let i = 0; i < n; i++) {
        const { uid, keys } = spans[i]!;
        const previous = view.getUint32(i * 8, true);
        const today = view.getUint32(i * 8 + 4, true);
        if (previous) for (const key of keys) add(uid, day - DAY, key, previous);
        if (today) for (const key of keys) add(uid, day, key, today);
      }
      return {
        micSec: view.getUint32(tail + 8, true),
        camSec: view.getUint32(tail + 12, true),
        shareSec: view.getUint32(tail + 16, true),
      };
    }
  }
  // A restored house may have been asleep for more than two Thai days.
  const media = { micSec: 0, camSec: 0, shareSec: 0 };
  for (const { uid, from, keys, flags } of spans) {
    if (!Number.isFinite(from) || !Number.isFinite(now) || from >= now) continue;
    addSpan(sql, uid, from, now, keys);
    const seconds = Math.round((now - from) / 1000);
    if (flags & 1) media.micSec += seconds;
    if (flags & 2) media.camSec += seconds;
    if (flags & 4) media.shareSec += seconds;
  }
  return media;
}

/** Per-person keys for a traffic report. */
export function netValues(report: NetReport) {
  const values: Record<string, number> = {};
  for (const path of NET_PATHS)
    for (const kind of NET_KINDS) {
      const pair = report[path]?.[kind];
      if (!pair) continue;
      const [up, down] = pair;
      if (up) values[`n.${path}.${kind}.u`] = up;
      if (down) values[`n.${path}.${kind}.d`] = down;
    }
  return values;
}

/**
 * A person's first tab opened: a new visit, or the same visit again after a short gap or a house restart. Returns
 * whether it was a new visit.
 */
export function personIn(sql: SqlStorage, uid: string, now: number, mobile: boolean) {
  const row = sql.exec<{ at: number; open: number }>('SELECT at, open FROM usage_live WHERE uid=?', uid).toArray()[0];
  // a house that restarted under people left their visit open: count what can be known (up to the last flush), go on
  const resumed = !!row && (row.open === 1 || now - row.at < RESUME_MS);
  if (row?.open === 1) addSpan(sql, uid, row.at, Math.min(now, row.at + USAGE_FLUSH_MS), ['online']);
  if (!resumed) addUsage(sql, uid, now, { visits: 1, [`hr.${thaiHour(now)}`]: 1, [mobile ? 'dev.m' : 'dev.d']: 1 });
  sql.exec(
    'INSERT INTO usage_live VALUES (?,?,1) ON CONFLICT(uid) DO UPDATE SET at=excluded.at, open=excluded.open',
    uid,
    now,
  );
  return !resumed;
}

/** Write a person's online time up to `now` (still here: the alarm; gone: their last tab closed). */
export function personTime(sql: SqlStorage, uid: string, now: number, gone: boolean) {
  const row = sql.exec<{ at: number; open: number }>('SELECT at, open FROM usage_live WHERE uid=?', uid).toArray()[0];
  if (!row?.open) return;
  addSpan(sql, uid, row.at, now, ['online']);
  sql.exec('UPDATE usage_live SET at=?, open=? WHERE uid=?', Math.max(row.at, now), gone ? 0 : 1, uid);
}

export function pruneUsage(sql: SqlStorage, now: number) {
  sql.exec('DELETE FROM usage_days WHERE day < ?', thaiMidnight(now) - USAGE_KEEP_DAYS * DAY);
  sql.exec('DELETE FROM usage_live WHERE open=0 AND at < ?', now - DAY);
}

export function eraseUsage(sql: SqlStorage, uid: string) {
  sql.exec('DELETE FROM usage_days WHERE uid=?', uid);
  sql.exec('DELETE FROM usage_live WHERE uid=?', uid);
}

export interface HouseUsage {
  people: { uid: string; name: string | null; joined: number | null; days: number[]; values: Record<string, number> }[];
  daily: { day: number; values: Record<string, number> }[];
}

/** Everything since the Thai day of `since`, per person (with their member name, if still a member) and per day. */
export function readUsage(sql: SqlStorage, since: number): HouseUsage {
  const from = thaiMidnight(since);
  const people = new Map<string, HouseUsage['people'][number]>();
  const person = (uid: string) => {
    let p = people.get(uid);
    if (!p) {
      p = { uid, name: null, joined: null, days: [], values: {} };
      people.set(uid, p);
    }
    return p;
  };
  for (const r of sql.exec<{ uid: string; key: string; total: number }>(
    'SELECT uid, key, SUM(value) total FROM usage_days WHERE day>=? GROUP BY uid, key',
    from,
  ))
    person(r.uid).values[r.key] = r.total;
  for (const r of sql.exec<{ uid: string; day: number }>(
    'SELECT DISTINCT uid, day FROM usage_days WHERE day>=? ORDER BY day',
    from,
  ))
    person(r.uid).days.push(r.day);
  for (const r of sql.exec<{ uid: string; name: string; joined: number }>(
    'SELECT m.uid, m.name, m.joined FROM members m WHERE m.banned=0 AND m.uid IN (SELECT DISTINCT uid FROM usage_days WHERE day>=?)',
    from,
  )) {
    const p = person(r.uid);
    p.name = r.name;
    p.joined = r.joined;
  }
  const daily = new Map<number, Record<string, number>>();
  for (const r of sql.exec<{ day: number; key: string; total: number }>(
    'SELECT day, key, SUM(value) total FROM usage_days WHERE day>=? GROUP BY day, key ORDER BY day',
    from,
  )) {
    const values = daily.get(r.day) ?? {};
    values[r.key] = r.total;
    daily.set(r.day, values);
  }
  return { people: [...people.values()], daily: [...daily].map(([day, values]) => ({ day, values })) };
}
