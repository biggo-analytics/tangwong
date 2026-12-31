import type { HouseEvent, Rsvp, SpaceClientMsg } from '@tangwong/protocol';
import { applyReply } from './events-rust';

export type NewEvent = Extract<SpaceClientMsg, { t: 'event.add' }>;
export type EventRow = Pick<HouseEvent, 'id' | 'uid' | 'name' | 'game' | 'at' | 'note'> & {
  rsvp: string;
  details: string;
};
export const EVENT_COLUMNS = 'id, uid, name, game, at, note, rsvp, details';

export function readEvent({ rsvp, details, ...row }: EventRow): HouseEvent {
  return { ...row, rsvp: JSON.parse(rsvp), ...JSON.parse(details) };
}

function details({ target, series, capacity, waiting }: Partial<HouseEvent>) {
  return JSON.stringify({ target, series, capacity, waiting: waiting?.length ? waiting : undefined });
}

/** Caller validates the last occurrence and the whole batch's quota before starting the transaction. */
export function insertSeries(
  sql: SqlStorage,
  host: { uid: string; name: string },
  m: NewEvent,
  dates: number[],
): number[] {
  const weeks = dates.length;
  const ids: number[] = [];
  for (const [i, at] of dates.entries()) {
    const row = sql
      .exec<{ id: number }>(
        'INSERT INTO events(uid, name, game, at, note, rsvp, details) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id',
        host.uid,
        host.name,
        m.game,
        at,
        m.note,
        JSON.stringify({ [host.uid]: 'yes' }),
        details(m),
      )
      .one();
    ids.push(row.id);
    if (weeks > 1) {
      const series = { id: ids[0]!, week: i + 1, weeks };
      sql.exec('UPDATE events SET details = ? WHERE id = ?', details({ ...m, series }), row.id);
    }
  }
  return ids;
}

/** Waitlisted members do not count as "yes" for older clients, reminders or exports. */
export function reply(sql: SqlStorage, event: HouseEvent, uid: string, answer?: Rsvp): boolean {
  if (!applyReply(event, uid, answer)) return false;
  sql.exec(
    'UPDATE events SET rsvp = ?, details = ? WHERE id = ?',
    JSON.stringify(event.rsvp),
    details(event),
    event.id,
  );
  return true;
}

/** Clear a departing member's RSVP and promote the next person, including on account erasure. */
export function leaveEvents(sql: SqlStorage, uid: string, erase = false): HouseEvent[] {
  const rows = sql
    .exec<EventRow>(
      `SELECT ${EVENT_COLUMNS} FROM events WHERE (rsvp LIKE ? OR details LIKE ?) AND at >= ?`,
      `%"${uid}"%`,
      `%"${uid}"%`,
      erase ? 0 : Date.now() - 3600000,
    )
    .toArray();
  return rows.map(readEvent).filter((e) => (erase || !!e.capacity) && reply(sql, e, uid));
}
