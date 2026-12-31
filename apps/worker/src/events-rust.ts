import { type HouseEvent, LINE_REPORT_MAX, type Rsvp } from '@tangwong/protocol';
import { bytes, scratchView, wasm } from './wasm';

/** Copy the validated dates before any DB or room work reuses the Wasm scratch space. */
export function eventDates(at: number, weeks: number, earliest: number, latest: number): number[] | null {
  const count = wasm.event_times(at, weeks, earliest, latest);
  if (count < 0) return null;
  const view = scratchView();
  return Array.from({ length: count }, (_, i) => view.getFloat64(i * 8, true));
}

// Identities never cross the boundary. Rust only needs the reply codes and
// aggregate counts to select the next reply and the FIFO prefix to admit.
const statuses = [undefined, 'yes', 'maybe', 'no', 'waiting'] as const;
export function applyReply(event: HouseEvent, uid: string, answer?: Rsvp): boolean {
  const { rsvp, waiting = [], capacity = 0 } = event;
  const old = waiting.includes(uid) ? 'waiting' : rsvp[uid];
  let yes = 0;
  for (const value of Object.values(rsvp)) if (value === 'yes') yes++;
  const promote = wasm.event_reply(statuses.indexOf(old), statuses.indexOf(answer), yes, waiting.length, capacity);
  if (promote === -1) return false;
  if (promote < 0) throw new RangeError('Invalid RSVP state');
  const next = statuses[bytes()[0]!];
  const queue = waiting.filter((id) => id !== uid);
  delete rsvp[uid];
  if (next === 'waiting') queue.push(uid);
  else if (next) rsvp[uid] = next;
  for (let i = 0; i < promote; i++) rsvp[queue[i]!] = 'yes';
  if (queue.length > promote) event.waiting = queue.slice(promote);
  else delete event.waiting;
  return true;
}

export function linePayload(text: string, reviewed: boolean): string | null {
  const boundary = !reviewed && text.length > LINE_REPORT_MAX ? text.charCodeAt(LINE_REPORT_MAX - 1) : 0;
  const units = wasm.line_payload_length(text.length, LINE_REPORT_MAX, boundary, Number(reviewed));
  return units < 0 ? null : text.slice(0, units);
}

export function nextLineCount(today: string, stored: string, ceiling: number): number {
  const [day, n] = stored.split('|');
  return wasm.line_next_count(Number(day === today), Number(n), ceiling);
}
