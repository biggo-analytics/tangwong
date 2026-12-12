#!/usr/bin/env node
/** Offline, dense-room movement model. Counts application bytes for one simulated second. */
import { pathToFileURL } from 'node:url';
import { decodeMove, decodeRelay, encodeMove, encodeRelay } from '../packages/protocol/src/move.ts';

const seats = 50; // SpaceDO.MAX_PEERS
const ticksPerSecond = 8;

export function movement(clients) {
  if (![100, 1000, 10000].includes(clients)) throw new RangeError('Unsupported population');
  // Keep all peers in range. One in ten walks at a steady cadence.
  const rooms = Array.from({ length: clients / seats }, () =>
    Array.from({ length: seats }, (_, i) => ({ sid: i + 1, x: 100 + i, y: 100, received: 0 })),
  );
  let inbound = 0;
  let outbound = 0;
  let inboundBytes = 0;
  let outboundBytes = 0;
  for (let tick = 0; tick < ticksPerSecond; tick++) {
    for (const room of rooms) {
      for (let i = 0; i < seats; i += 10) {
        const actor = room[i];
        actor.y += 8;
        const frame = encodeMove({ x: actor.x, y: actor.y, dir: 'down' });
        const move = decodeMove(frame);
        if (!move) throw new Error('Move decode failed');
        inbound++;
        inboundBytes += frame.byteLength;
        const relay = encodeRelay(actor.sid, move);
        for (const peer of room) {
          if (peer === actor) continue;
          const decoded = decodeRelay(relay);
          if (decoded?.sid !== actor.sid || decoded.y !== actor.y) throw new Error('Relay mismatch');
          peer.received++;
          outbound++;
          outboundBytes += relay.byteLength;
        }
      }
    }
  }
  return {
    clients,
    houses: rooms.length,
    inbound,
    outbound,
    inboundBytes,
    outboundBytes,
    maxPerClient: Math.max(...rooms.flat().map((p) => p.received)),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const clients of [100, 1000, 10000]) console.log(JSON.stringify(movement(clients)));
}
