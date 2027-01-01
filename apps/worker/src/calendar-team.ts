import type { CalAlso, CalEntry, CalLeave } from '@tangwong/protocol';
import type { ExtraEntry, ProviderData, TeamTask } from '@tangwong/protocol/team';
import { calMoments, dateOf, dayNr, msOf } from './calendar-rust';
import { projectAllowance } from './team-entitlements';
import type { Project } from './team-project';

/*
 * What the team rooms have to say to the calendar of the house (ADR 0058): the cards of a room's Trello board that are
 * due, its appointments and what it publishes, its tasks with a day, and the leave that was asked for there. Who sees a
 * room is its own rule (ADR 0031): the owner of the house and whoever was let in, and only the tools that are switched on
 * there and that the plan of the house has. Nothing is copied: it is read from the room each time.
 */

export interface TeamScope {
  /** Who owns the house. Every room is open to them. */
  owner: string;
  /** The first map is in use, which has a meeting room of its own. */
  builtIn: boolean;
  /** What a room is connected to now. Cards that came through anything else are not shown. */
  stamp(zone: string): string | undefined;
}

export interface TeamRoom {
  zone: string;
  on: ReadonlySet<string>;
  /** Who was let in. The owner of the house is only among them when somebody put them there. */
  people: ReadonlySet<string>;
  /** Who looks after the room, the owner of the house always. */
  admins: ReadonlySet<string>;
  /** Trello names in small letters, and whose they are. */
  trello: ReadonlyMap<string, string>;
}

/** Names shown on one card. */
const WHO_MAX = 20;
/** Stages of the rooms' own forms: leave that was agreed to, and something that is published. */
const AGREED = 1;
const PUBLISHED = 3;

type Row = Record<string, SqlStorageValue>;
type Meeting = Extract<ExtraEntry, { feature: 'calendar' | 'content' | 'leave' }>;
type Card = NonNullable<ProviderData['trello']>['cards'][number];

/** The rooms with tools that are switched on, as the plan of the house allows. */
export function teamRooms(sql: SqlStorage, { owner, builtIn }: TeamScope, now: number): TeamRoom[] {
  const plan = projectAllowance(sql, now);
  return sql
    .exec<Row & { zone: string; enabled: string; access: string; ids: string }>(
      `SELECT p.zone, p.body->'$.enabled' AS enabled, p.body->'$.access' AS access, p.body->'$.identities' AS ids
       FROM team_projects p LEFT JOIN rooms r ON r.id = p.room
       WHERE ((p.zone = 'meet' AND ? = 1) OR (r.meet = 1 AND r.deleted_at IS NULL))
         AND json_array_length(p.body, '$.enabled') > 0
       ORDER BY p.room, p.zone`,
      Number(builtIn),
    )
    .toArray()
    .filter(({ zone }) => !plan || plan.zones.includes(zone))
    .map(({ zone, enabled, access, ids }) => {
      const people = JSON.parse(access) as Project['access'];
      const names = JSON.parse(ids) as Project['identities'];
      return {
        zone,
        on: new Set((JSON.parse(enabled) as string[]).filter((f) => !plan || plan.features.some((has) => has === f))),
        people: new Set(people.map((p) => p.uid)),
        admins: new Set([owner, ...people.filter((p) => p.admin).map((p) => p.uid)]),
        trello: new Map(names.filter((n) => n.trello).map((n) => [n.trello.toLowerCase(), n.uid])),
      };
    });
}

/** The rooms that this person may open. */
export const openTo = (rooms: readonly TeamRoom[], uid: string, { owner }: TeamScope): TeamRoom[] =>
  rooms.filter((room) => uid === owner || room.people.has(uid));

/** What the rooms have between two days, with the tool it belongs to switched on. */
function meetings(sql: SqlStorage, rooms: readonly TeamRoom[], from: string, to: string) {
  const by = new Map(rooms.map((room) => [room.zone, room]));
  return sql
    .exec<Row & { zone: string; entry: string }>(
      `SELECT p.zone, e.value AS entry FROM team_projects p JOIN json_each(p.body, '$.extras.entries') e
       WHERE p.zone IN (SELECT value FROM json_each(?)) AND e.value->>'$.feature' IN ('calendar', 'content', 'leave')
         AND e.value->>'$.end' >= ? AND e.value->>'$.start' < ?`,
      JSON.stringify([...by.keys()]),
      msOf(from, 0),
      msOf(dateOf(dayNr(to) + 1), 0),
    )
    .toArray()
    .map(({ zone, entry }) => ({ room: by.get(zone)!, e: JSON.parse(entry) as Meeting }))
    .filter(({ room, e }) => room.on.has(e.feature));
}

export interface Look {
  uid: string;
  from: string;
  to: string;
  /** What the house shows of the leave of others. */
  show: CalLeave;
  /** What the page can show beside the first kinds. */
  also: ReadonlySet<CalAlso>;
  limit: number;
  now: number;
  /** Somebody of the house, or nothing for whoever has left. */
  name(uid: string): string | undefined;
}

/** What one person sees of the rooms that they may open. */
export function teamEntries(
  sql: SqlStorage,
  rooms: readonly TeamRoom[],
  stamp: TeamScope['stamp'],
  look: Look,
): CalEntry[] {
  const { uid, from, to, also, limit } = look;
  const out: CalEntry[] = [];
  const seen = meetings(sql, rooms, from, to).filter(({ room, e }) => {
    if (e.feature !== 'leave') return also.has('team');
    if (!look.name(e.uid)) return false;
    const rights = e.uid === uid || room.admins.has(uid);
    return e.stage === AGREED ? rights || look.show !== 'none' : e.stage === 0 && rights && also.has('ask');
  });
  for (const { row, at } of calMoments(seen, ({ e }) => [e.start, e.end], from, to, limit)) {
    const { room, e } = row;
    const own = e.uid === uid;
    const entry = { id: `${room.zone}.${e.id}`, ...at, uid: e.uid, team: room.zone };
    if (e.feature === 'leave') {
      const waits = e.stage !== AGREED;
      out.push({
        ...entry,
        k: 'leave',
        title: `${look.name(e.uid)} ${waits ? 'ขอลา' : 'ลา'}`,
        ...(own && { mine: true }),
        ...(waits && { wait: true }),
      });
    } else
      out.push({
        ...entry,
        k: 'team',
        title: e.title,
        ...((own || room.people.has(uid)) && { mine: true }),
        ...(e.link && { url: e.link }),
        ...(e.feature === 'content' && { list: e.page, ...(e.stage === PUBLISHED && { done: true }) }),
      });
  }
  const cards = also.has('trello') ? trelloEntries(sql, rooms, stamp, look) : [];
  const shown = new Set(cards.map((card) => `${card.id} ${card.day}`));
  const jobs = also.has('job') ? jobEntries(sql, rooms, look, shown) : [];
  return [...out, ...cards, ...jobs];
}

/** Tasks of the rooms that have a day. One that was made from a card of Trello is left out beside that card. */
function jobEntries(
  sql: SqlStorage,
  rooms: readonly TeamRoom[],
  { uid, from, to, limit }: Look,
  shown: ReadonlySet<string>,
): CalEntry[] {
  const by = new Map(rooms.filter((room) => room.on.has('work')).map((room) => [room.zone, room]));
  if (!by.size) return [];
  return sql
    .exec<Row & { zone: string; task: string }>(
      `SELECT p.zone, t.value AS task FROM team_projects p JOIN json_each(p.body, '$.tasks') t
       WHERE p.zone IN (SELECT value FROM json_each(?)) AND t.value->>'$.due' BETWEEN ? AND ?
       ORDER BY t.value->>'$.due' LIMIT ?`,
      JSON.stringify([...by.keys()]),
      from,
      to,
      limit,
    )
    .toArray()
    .flatMap(({ zone, task }): CalEntry[] => {
      const { id, title, due, owner, helper, status, source, url } = JSON.parse(task) as TeamTask;
      if (source?.startsWith('trello:') && shown.has(`${zone}.${source.slice(7)} ${due}`)) return [];
      const who = [owner, ...(helper && by.get(zone)!.on.has('help') ? [helper] : [])];
      return [
        {
          k: 'job',
          id: `${zone}.${id}`,
          title,
          day: due,
          who,
          team: zone,
          ...(who.includes(uid) && { mine: true }),
          ...(status === 'done' && { done: true }),
          ...(url && { url }),
        },
      ];
    });
}

/** The cards with a due date on the Trello boards of the rooms, as they were when the board was last read. */
function trelloEntries(
  sql: SqlStorage,
  rooms: readonly TeamRoom[],
  stamp: TeamScope['stamp'],
  { uid, from, to, limit, now }: Look,
): CalEntry[] {
  const by = new Map(trelloRooms(rooms).map((room) => [room.zone, room]));
  if (!by.size) return [];
  const due: { room: TeamRoom; board: string; list: string | undefined; card: Card }[] = [];
  for (const { zone, route, body } of sql.exec<Row & { zone: string; route: string; body: string }>(
    `SELECT zone, route, body FROM team_sources
     WHERE provider = 'trello' AND body IS NOT NULL AND expiry > ? AND zone IN (SELECT value FROM json_each(?))
     ORDER BY zone`,
    now,
    JSON.stringify([...by.keys()]),
  )) {
    const board = stamp(zone) === route && (JSON.parse(body) as ProviderData).trello;
    if (!board) continue;
    const lists = new Map(board.lists.map((list) => [list.id, list.name]));
    for (const card of board.cards)
      if (card.due) due.push({ room: by.get(zone)!, board: board.name, list: lists.get(card.list), card });
  }
  return calMoments(due, ({ card }) => [Date.parse(card.due!)], from, to, limit).map(({ row, at }): CalEntry => {
    const { room, board, list, card } = row;
    const who = card.members.flatMap((name) => room.trello.get(name.toLowerCase()) ?? []);
    return {
      k: 'trello',
      id: `${room.zone}.${card.id}`,
      title: card.title,
      ...at,
      ...(who.length && { who: who.slice(0, WHO_MAX) }),
      ...(who.includes(uid) && { mine: true }),
      ...(card.done && { done: true }),
      board,
      ...(list && { list }),
      url: card.url,
      team: room.zone,
    };
  });
}

/** The rooms that have their Trello board switched on. */
export const trelloRooms = (rooms: readonly TeamRoom[]) => rooms.filter((room) => room.on.has('trello'));

/** Somebody who is busy because of a team room, in milliseconds: an appointment of the room, or leave (no title). */
export interface TeamBusy {
  room: TeamRoom;
  uids: readonly string[];
  start: number;
  end: number;
  title?: string;
}
/** When the people of the rooms have no time. Leave that nobody has agreed to yet does not count. */
export function teamBusy(sql: SqlStorage, rooms: readonly TeamRoom[], from: string, to: string): TeamBusy[] {
  return meetings(sql, rooms, from, to).flatMap(({ room, e }): TeamBusy[] => {
    const { start, end } = e;
    if (e.feature === 'calendar')
      return [{ room, uids: [...new Set([e.uid, ...room.people])], start, end, title: e.title }];
    return e.feature === 'leave' && e.stage === AGREED ? [{ room, uids: [e.uid], start, end }] : [];
  });
}
