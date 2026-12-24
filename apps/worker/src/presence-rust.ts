import { isPrivateZone, type PeerInfo, STALE_MS } from '@tangwong/protocol';
import { bytes, scratchView, wasm } from './wasm';

type Seat = Pick<PeerInfo, 'zone' | 'mic' | 'cam' | 'share'>;

/** Per connection, including a second tab. Consumers deduplicate user IDs separately. */
export function presenceCounts(peers: readonly { p: Seat }[], meetingZones: readonly string[]) {
  // One built-in meeting and up to 40 custom ones, at most 50 active sockets.
  if (peers.length > 127 || meetingZones.length > 253) throw new RangeError('House snapshot too large');
  const zones = new Map<string, number>();
  for (const zone of meetingZones) if (!zones.has(zone)) zones.set(zone, zones.size + 3);
  const buf = bytes();
  for (let i = 0; i < peers.length; i++) {
    const { zone, mic, cam, share } = peers[i]!.p;
    buf[i * 2] = zones.get(zone) ?? (zone === 'yard' ? 0 : isPrivateZone(zone) ? 1 : 2);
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

type Tab<T> = { ws: T; p: { uid: string; seen?: number } };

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
