import { isPrivateZone, type PeerInfo, TILE, type TileRect } from '@tangwong/protocol';
import { bytes, scratchView, wasm } from './wasm';

export const INTEREST_RADIUS = wasm.spatial_interest_radius();
export const NEAR_RADIUS = wasm.spatial_near_radius();

type Position = Pick<PeerInfo, 'x' | 'y'>;
type Participant = Pick<PeerInfo, 'x' | 'y' | 'sid' | 'zone' | 'call'>;
const HEAR = 1;
const SHARE = 2;

function access(a: Participant, b: Participant) {
  return wasm.spatial_access(
    a.x,
    a.y,
    b.x,
    b.y,
    Number(isPrivateZone(a.zone)),
    Number(isPrivateZone(b.zone)),
    Number(a.zone === b.zone),
    Number(a.sid === b.sid),
    Number(a.call),
    Number(b.call),
  );
}

/** Near chat respects private zones. House calls and self-visibility apply only to the share. */
export function canHear(a: Participant, b: Participant): boolean {
  return (access(a, b) & HEAR) !== 0;
}

export function seesShare(viewer: Participant, sharer: Participant): boolean {
  return (access(viewer, sharer) & SHARE) !== 0;
}

/**
 * Use the sender as the source for near chat. For pen and clear, the source
 * is the sharer and the optional drawer must not receive an echo. Results
 * belong to the caller because encoding a pen relay reuses Wasm scratch.
 */
export function planAudience(
  source: Participant,
  peers: readonly { p: Participant }[],
  result: Uint8Array,
  drawer?: number,
) {
  const data = scratchView();
  const count = peers.length;
  if (count > result.length || count * 17 > data.byteLength) throw new RangeError('Invalid audience size');
  const privateSource = isPrivateZone(source.zone);
  for (let i = 0; i < count; i++) {
    const p = peers[i]!.p;
    const same = p.zone === source.zone;
    const offset = i * 17;
    data.setFloat64(offset, p.x, true);
    data.setFloat64(offset + 8, p.y, true);
    // With a private source, equality alone decides whether the zone matches.
    const flags =
      (!same && !privateSource && isPrivateZone(p.zone) ? 1 : 0) |
      (same ? 2 : 0) |
      (p.sid === source.sid ? 4 : 0) |
      (p.call ? 8 : 0) |
      (p.sid === drawer ? 16 : 0);
    data.setUint8(offset + 16, flags);
  }
  const written = wasm.audience_plan(
    source.x,
    source.y,
    Number(privateSource),
    Number(source.call),
    Number(drawer !== undefined),
    count,
  );
  if (written !== count) throw new RangeError('Invalid audience plan');
  result.set(bytes().subarray(0, count));
  return result;
}

// A zero mask skips the recipient. The caller keeps ownership of the queue and WebSocket ordering.
export const REFRESH = 2;
export const BATCH_FORWARD = 4;
export const BATCH_REFRESH = 8;

export function relayFlags(
  me: Position & { moveBatch?: boolean },
  previous: Position,
  peer: Position & { batch?: boolean },
  online: number,
): number {
  return wasm.spatial_relay(
    me.x,
    me.y,
    previous.x,
    previous.y,
    peer.x,
    peer.y,
    online,
    Number(!!me.moveBatch),
    Number(!!peer.batch),
  );
}

/** Preserve Map order, including the mover. Copy before encoding any relay reuses scratch. */
export function planRelays(
  me: Position & { moveBatch?: boolean },
  previous: Position,
  peers: Iterable<Position & { batch?: boolean }>,
  result: Uint8Array,
) {
  const data = scratchView();
  let count = 0;
  for (const p of peers) {
    const offset = count++ * 17;
    data.setFloat64(offset, p.x, true);
    data.setFloat64(offset + 8, p.y, true);
    data.setUint8(offset + 16, Number(!!p.batch));
  }
  const written = wasm.spatial_relays(me.x, me.y, previous.x, previous.y, count, Number(!!me.moveBatch));
  if (written !== count) throw new RangeError('Invalid relay count');
  result.set(bytes().subarray(0, count));
  return result;
}

/** Keep the last ten accepted moves on the socket. Older attachments only have lastMove. */
export function admitMove(p: { lastMove: number; moveTimes?: number[] }, now: number): boolean {
  const times = p.moveTimes ?? (p.lastMove ? [p.lastMove] : []);
  const view = scratchView();
  if (times.length > view.byteLength / 8) return false;
  for (let i = 0; i < times.length; i++) view.setFloat64(i * 8, times[i]!, true);
  const result = wasm.spatial_admit_move(times.length, now);
  const expired = result >>> 1;
  if (expired) times.splice(0, expired);
  if (!(result & 1)) return false;
  times.push(now);
  p.moveTimes = times;
  p.lastMove = now;
  return true;
}

export function containsFoot(r: TileRect, x: number, y: number): boolean {
  return !!wasm.spatial_contains_foot(r.x, r.y, r.w, r.h, x, y, TILE);
}

export function containsTile(r: TileRect, t: Position): boolean {
  return !!wasm.spatial_contains_tile(r.x, r.y, r.w, r.h, t.x, t.y);
}

export function containsRect(r: TileRect, child: TileRect): boolean {
  return !!wasm.spatial_contains_rect(r.x, r.y, r.w, r.h, child.x, child.y, child.w, child.h);
}

export function intersection(a: TileRect, b: TileRect): TileRect | null {
  if (!wasm.spatial_intersection(a.x, a.y, a.w, a.h, b.x, b.y, b.w, b.h)) return null;
  const view = scratchView();
  return {
    x: view.getFloat64(0, true),
    y: view.getFloat64(8, true),
    w: view.getFloat64(16, true),
    h: view.getFloat64(24, true),
  };
}
