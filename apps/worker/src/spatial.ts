import { isPrivateZone, type PeerInfo, TILE, type TileRect } from '@tangwong/protocol';
import { bytes, wasm } from './wasm';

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

function scratch() {
  const buf = bytes();
  return new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
}

/** Keep the last ten accepted moves on the socket. Older attachments only have lastMove. */
export function admitMove(p: { lastMove: number; moveTimes?: number[] }, now: number): boolean {
  const times = p.moveTimes ?? (p.lastMove ? [p.lastMove] : []);
  const view = scratch();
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
  const view = scratch();
  return {
    x: view.getFloat64(0, true),
    y: view.getFloat64(8, true),
    w: view.getFloat64(16, true),
    h: view.getFloat64(24, true),
  };
}
