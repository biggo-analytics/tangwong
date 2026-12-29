import type { NetReport } from '@tangwong/protocol';
import { NET_KINDS, NET_PATHS } from '@tangwong/protocol';
import { thaiHour, thaiMidnight } from './bangkok';
import { scratchView, wasm } from './wasm';

export { thaiHour, thaiMidnight };

/**
 * Per-person daily usage in one house, for the operator's monitor (ADR 0028). The house writes to its own SQLite only,
 * synchronously and without any call out. What a socket does is counted on the socket itself (a Tally) and written every
 * USAGE_FLUSH_MS, when the socket goes and before a reading. A person has one row for each Thai day, with all of their
 * values in it: rows written are what storage costs, whatever their size. Values are counts, seconds or bytes; no text,
 * positions or who-talked-to-whom.
 */
export const USAGE_KEEP_DAYS = 90;
const DAY = 86_400_000;
/** A person who comes back this soon after their last tab closed continues the same visit (a reload, a network blip). */
export const RESUME_MS = 2 * 60_000;
/** The house alarm writes open spans and tallies out when the first of them is this old: a restart loses no more. */
export const USAGE_FLUSH_MS = 5 * 60_000;

/** Counts, seconds and bytes by key. */
type Values = Record<string, number>;
/** A person's values by Thai day (its midnight). */
export type Days = Map<number, Values>;

// usage_days is the older form, a row for each key. Nothing writes it any more; readUsage still adds it up, until its
// last day is 90 days old and dropped.
export const USAGE_SCHEMA = `CREATE TABLE IF NOT EXISTS usage_sums(uid TEXT NOT NULL, day INTEGER NOT NULL, n TEXT NOT NULL, PRIMARY KEY(uid,day)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS usage_days(uid TEXT NOT NULL, day INTEGER NOT NULL, key TEXT NOT NULL, value INTEGER NOT NULL, PRIMARY KEY(uid,day,key)) WITHOUT ROWID;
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

/** Add the values that are positive whole numbers. */
function addValues(to: Values, values: Values): Values {
  for (const [key, value] of Object.entries(values))
    if (Number.isSafeInteger(value) && value > 0) to[key] = (to[key] ?? 0) + value;
  return to;
}

/** What a map has for a key, made when there is nothing yet. */
function entry<K, V>(map: Map<K, V>, key: K, make: () => V): V {
  let value = map.get(key);
  if (value === undefined) {
    value = make();
    map.set(key, value);
  }
  return value;
}

const addDay = (days: Days, day: number, values: Values) =>
  addValues(
    entry(days, day, () => ({})),
    values,
  );

/** Add to a person's row of one Thai day. */
function writeDay(sql: SqlStorage, uid: string, day: number, values: Values) {
  const before = sql.exec<{ n: string }>('SELECT n FROM usage_sums WHERE uid=? AND day=?', uid, day).toArray()[0]?.n;
  const n = JSON.stringify(addValues(before ? JSON.parse(before) : {}, values));
  if (n === (before ?? '{}')) return;
  sql.exec('INSERT INTO usage_sums VALUES (?,?,?) ON CONFLICT(uid,day) DO UPDATE SET n=excluded.n', uid, day, n);
}

/** Add to this person's values for the day of `at`. Values that are not positive whole numbers are skipped. */
export function addUsage(sql: SqlStorage, uid: string, at: number, values: Values) {
  writeDay(sql, uid, thaiMidnight(at), values);
}

/** What a socket has counted and not written yet: counts, seconds and bytes by key, all on the Thai day of the first. */
export interface Tally {
  /** When the first of it began. */
  at: number;
  n: Values;
}

export function addTally(tally: Tally, values: Values) {
  addValues(tally.n, values);
}

/** Add one person's values to the house-wide counters: seconds of media, and traffic by path. */
export function houseTotals(
  values: Values,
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

/** The seconds of a span by Thai day, oldest first. */
function spanDays(from: number, to: number) {
  const days: [day: number, seconds: number][] = [];
  let start = from;
  while (start < to) {
    const n = wasm.usage_days(start, to);
    if (!n) break;
    const buf = scratchView();
    let day = buf.getFloat64(0, true);
    for (let i = 0; i < n; i++, day += DAY) {
      const seconds = buf.getUint32(8 + i * 4, true);
      if (seconds) days.push([day, seconds]);
    }
    if (day <= start) break;
    start = day;
  }
  return days;
}

/** Add the time of one span under each of its keys. */
export function addSpan(sql: SqlStorage, uid: string, from: number, to: number, keys: string[]) {
  if (!keys.length) return;
  for (const [day, seconds] of spanDays(from, to))
    writeDay(sql, uid, day, Object.fromEntries(keys.map((key) => [key, seconds])));
}

export type UsageSpan = { uid: string; from: number; keys: string[]; flags: number };

/**
 * Add up a whole house by person and Thai day: every open span up to now, and what the sockets tallied. `media` are the
 * seconds of the spans alone. The keys of a span come from usageKeys and are unique.
 */
export function sumUsage(spans: UsageSpan[], now: number, tallies: ({ uid: string } & Tally)[] = []) {
  const people = new Map<string, Days>();
  const daysOf = (uid: string): Days => entry(people, uid, () => new Map());
  const media = splitSpans(spans, now, (uid, day, keys, seconds) => {
    const values = entry(daysOf(uid), day, () => ({}) as Values);
    for (const key of keys) values[key] = (values[key] ?? 0) + seconds;
  });
  for (const { uid, at, n } of tallies) addDay(daysOf(uid), thaiMidnight(at), n);
  return { people, media };
}

function splitSpans(
  spans: UsageSpan[],
  now: number,
  add: (uid: string, day: number, keys: string[], seconds: number) => void,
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
        if (previous) add(uid, day - DAY, keys, previous);
        if (today) add(uid, day, keys, today);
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
    for (const [day, part] of spanDays(from, now)) add(uid, day, keys, part);
    const seconds = Math.round((now - from) / 1000);
    if (flags & 1) media.micSec += seconds;
    if (flags & 2) media.camSec += seconds;
    if (flags & 4) media.shareSec += seconds;
  }
  return media;
}

/** Per-person keys for a traffic report. */
export function netValues(report: NetReport) {
  const values: Values = {};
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

/**
 * Write a person's online time up to `now` (still here: the alarm; gone: their last tab closed), together with what
 * else is known of their `days`.
 */
export function personTime(sql: SqlStorage, uid: string, now: number, gone: boolean, days: Days = new Map()) {
  const row = sql.exec<{ at: number; open: number }>('SELECT at, open FROM usage_live WHERE uid=?', uid).toArray()[0];
  if (row?.open) {
    for (const [day, online] of spanDays(row.at, now)) addDay(days, day, { online });
    sql.exec('UPDATE usage_live SET at=?, open=? WHERE uid=?', Math.max(row.at, now), gone ? 0 : 1, uid);
  }
  for (const [day, values] of days) writeDay(sql, uid, day, values);
}

export function pruneUsage(sql: SqlStorage, now: number) {
  const first = thaiMidnight(now) - USAGE_KEEP_DAYS * DAY;
  for (const table of ['usage_sums', 'usage_days']) sql.exec(`DELETE FROM ${table} WHERE day < ?`, first);
  sql.exec('DELETE FROM usage_live WHERE open=0 AND at < ?', now - DAY);
}

export function eraseUsage(sql: SqlStorage, uid: string) {
  for (const table of ['usage_sums', 'usage_days', 'usage_live']) sql.exec(`DELETE FROM ${table} WHERE uid=?`, uid);
}

export interface HouseUsage {
  people: { uid: string; name: string | null; joined: number | null; days: number[]; values: Values }[];
  daily: { day: number; values: Values }[];
}

/** Everything since the Thai day of `since`, per person (with their member name, if still a member) and per day. */
export function readUsage(sql: SqlStorage, since: number): HouseUsage {
  const from = thaiMidnight(since);
  const people = new Map<string, HouseUsage['people'][number]>();
  const daily: Days = new Map();
  for (const { uid, day, n } of sql.exec<{ uid: string; day: number; n: string }>(
    `SELECT uid, day, n FROM usage_sums WHERE day>=? UNION ALL
     SELECT uid, day, json_group_object(key, value) FROM usage_days WHERE day>=? GROUP BY uid, day ORDER BY uid, day`,
    from,
    from,
  )) {
    const values = JSON.parse(n) as Values;
    const p = entry(people, uid, () => ({ uid, name: null, joined: null, days: [], values: {} }));
    // (the day the form changed can be in both tables)
    if (p.days.at(-1) !== day) p.days.push(day);
    addValues(p.values, values);
    addDay(daily, day, values);
  }
  for (const r of sql.exec<{ uid: string; name: string; joined: number }>(
    'SELECT uid, name, joined FROM members WHERE banned=0',
  )) {
    const p = people.get(r.uid);
    if (p) Object.assign(p, { name: r.name, joined: r.joined });
  }
  return {
    people: [...people.values()],
    daily: [...daily].sort(([a], [b]) => a - b).map(([day, values]) => ({ day, values })),
  };
}
