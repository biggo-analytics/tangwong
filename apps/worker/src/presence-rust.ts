import { areaOfZone, isPrivateZone, type PeerInfo, STALE_MS } from '@tangwong/protocol';
import { bytes, scratchView, wasm } from './wasm';

type Seat = Pick<PeerInfo, 'zone' | 'mic' | 'cam' | 'share'>;

/** Out in the open: the yard, or an area beside the house (an older page reads the zone of an area as a room). */
export const inTheOpen = (zone: string) => zone === 'yard' || areaOfZone(zone) > 0;

/** Per connection, including a second tab. Consumers deduplicate user IDs separately. */
export function presenceCounts(peers: readonly { p: Seat }[], meetingZones: readonly string[]) {
  // One built-in meeting and up to 40 custom ones, at most 50 active sockets.
  if (peers.length > 127 || meetingZones.length > 253) throw new RangeError('House snapshot too large');
  const zones = new Map<string, number>();
  for (const zone of meetingZones) if (!zones.has(zone)) zones.set(zone, zones.size + 3);
  const buf = bytes();
  for (let i = 0; i < peers.length; i++) {
    const { zone, mic, cam, share } = peers[i]!.p;
    buf[i * 2] = zones.get(zone) ?? (inTheOpen(zone) ? 0 : isPrivateZone(zone) ? 1 : 2);
    buf[i * 2 + 1] = Number(mic) | (Number(cam) << 1) | (Number(share) << 2);
  }
  const rooms = wasm.presence_counts(peers.length);
  return {
    zones: { yard: buf[0]!, private: buf[1]!, common: buf[2]!, meeting: buf[3]! },
    microphones: buf[4]!,
    cameras: buf[5]!,
    shares: buf[6]!,
    meetingSizes: Array.from(buf.subarray(7, 7 + rooms)),
  };
}

type Tab<T> = { ws: T; p: { uid: string; seen?: number; tab?: string } };

/** Read each timestamp once. Return an owned list before drop() can reuse Wasm memory. */
export function staleTabs<T>(
  tabs: readonly Tab<T>[],
  now: number,
  loneMs: number,
  ping: (ws: T) => number | undefined,
): T[] {
  if (!tabs.length) return [];
  if (tabs.length > 127) throw new RangeError('House snapshot too large');
  const slots = new Map<string, number>();
  const view = scratchView();
  for (let i = 0; i < tabs.length; i++) {
    const { ws, p } = tabs[i]!;
    const lastPing = ping(ws);
    let slot = slots.get(p.uid);
    if (slot === undefined) {
      slot = slots.size;
      slots.set(p.uid, slot);
    }
    view.setFloat64(9 * i, now - Math.max(lastPing ?? 0, p.seen ?? 0), true);
    view.setUint8(9 * i + 8, slot | (lastPing === undefined ? 0 : 128));
  }
  const count = wasm.stale_tabs(tabs.length, STALE_MS, loneMs);
  const expired: T[] = [];
  // A corrupted timestamp must not cause a disconnection.
  for (let i = 0; i < count; i++) expired.push(tabs[view.getUint8(i)]!.ws);
  return expired;
}

/**
 * When staleTabs could next find a tab to let go, so that the house can sleep until then. The runtime answers a ping
 * without waking the house: a live tab has usually been heard from again by that time, and gets a new one. A tab past
 * its time that staleTabs keeps (none of the person's others is livelier) is looked at again after `again`.
 */
export function nextStale<T>(
  tabs: readonly Tab<T>[],
  now: number,
  loneMs: number,
  again: number,
  ping: (ws: T) => number | undefined,
): number {
  const sockets = new Map<string, number>();
  for (const { p } of tabs) sockets.set(p.uid, (sockets.get(p.uid) ?? 0) + 1);
  let next = Number.POSITIVE_INFINITY;
  for (const { ws, p } of tabs) {
    const at = ping(ws);
    if (at === undefined && !p.tab) continue; // an old client: it never pings and is never let go
    // the first ping may still come, unseen
    const heard = at === undefined ? now : Math.max(at, p.seen ?? 0);
    const due = heard + (sockets.get(p.uid)! > 1 ? STALE_MS : loneMs) + 1;
    next = Math.min(next, due > now ? due : now + again);
  }
  return next;
}

/** Only the locked rooms need checks. Each entry in the snapshot is an active connection. */
export function emptyMeetings(peers: readonly { p: { zone: string } }[], locked: string[]): string[] {
  if (!locked.length || !peers.length) return locked;
  // With many locks, indexing occupied zones once avoids packing a large map for Wasm.
  if (locked.length > 5 || peers.length > 127) {
    const occupied = new Set(peers.map(({ p }) => p.zone));
    return locked.filter((zone) => !occupied.has(zone));
  }
  const slots = new Map<string, number>();
  for (let i = 0; i < locked.length; i++) slots.set(locked[i]!, i);
  const data = bytes();
  for (let i = 0; i < peers.length; i++) data[i] = slots.get(peers[i]!.p.zone) ?? 255;
  const n = wasm.empty_meetings(peers.length, locked.length);
  if (n < 0) throw new RangeError('Invalid lock snapshot');
  return Array.from(data.subarray(0, n), (i) => locked[i]!);
}
