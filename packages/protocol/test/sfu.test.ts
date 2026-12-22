import { expect, it } from 'vitest';
import { MAX_SPACE_MESSAGE_BYTES, parseMessage, SFU_FRAME, SpaceClientSchema } from '../src';

const message = (action: unknown) => JSON.stringify({ v: 1, t: 'sfu', epoch: 1, req: 1, action });
const parses = (action: unknown) => parseMessage(SpaceClientSchema, message(action), SFU_FRAME).ok;
it('accepts a bounded multi-track SDP without raising limits on ordinary house messages', () => {
  const a = { op: 'answer', sdp: 'a'.repeat(100000) };
  expect(parses(a)).toBe(true);
  expect(parseMessage(SpaceClientSchema, message(a), MAX_SPACE_MESSAGE_BYTES).ok).toBe(false);
  expect(parses({ ...a, sdp: 'a'.repeat(SFU_FRAME) })).toBe(false);
});
it('bounds allocation requests and rejects unknown operations, sources and media', () => {
  const track = { kind: 'cam', sid: 1, rev: 2 };
  expect(parses({ op: 'pull', tracks: [track] })).toBe(true);
  expect(parses({ op: 'pull', tracks: [{ ...track, kind: 'data' }] })).toBe(false);
  expect(parses({ op: 'pull', tracks: [{ ...track, sid: 0 }] })).toBe(false);
  expect(parses({ op: 'pull', tracks: Array(65).fill(track) })).toBe(false);
  expect(parses({ op: 'pull', tracks: [] })).toBe(false);
  expect(parses({ op: 'trim', sdp: 'v=0', mids: ['../id'] })).toBe(false);
  expect(parses({ op: 'publish', sdp: 'v=0', tracks: [{ mid: '0', kind: 'mic' }] })).toBe(true);
  expect(parses({ op: 'proxy' })).toBe(false);
});

it('bounds incremental publication changes on the existing connection', () => {
  const tracks = [
    { kind: 'cam', mid: '1' },
    { kind: 'screen', mid: '2' },
  ];
  expect(parses({ op: 'extend', sdp: 'offer', tracks })).toBe(true);
  expect(parses({ op: 'extend', sdp: 'offer', tracks: [] })).toBe(false);
  expect(parses({ op: 'extend', sdp: 'offer', tracks: [...tracks, { kind: 'mic', mid: '3' }] })).toBe(false);
  expect(parses({ op: 'withdraw', sdp: 'offer', kinds: ['cam'] })).toBe(true);
  expect(parses({ op: 'withdraw', sdp: 'offer', kinds: ['unknown'] })).toBe(false);
  expect(parses({ op: 'withdraw', sdp: 'offer', kinds: [] })).toBe(false);
});
