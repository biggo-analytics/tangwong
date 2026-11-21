import { pokdeng, tableMessageSchema } from '@tangwong/games';
import fc from 'fast-check';
import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import {
  DIRS,
  decodeMove,
  decodeRelay,
  encodeMove,
  encodeRelay,
  LookSchema,
  MAX_MESSAGE_BYTES,
  MAX_SPACE_MESSAGE_BYTES,
  NameSchema,
  parseMessage,
  SpaceClientSchema,
} from '../src/index';

/** Pok Deng's table messages: core table messages plus the game's own, in the `v` envelope. */
const TableClientSchema = tableMessageSchema(pokdeng.messages);

describe('JSON messages', () => {
  it('accepts valid table and space messages', () => {
    expect(parseMessage(TableClientSchema, '{"v":1,"t":"cut","at":17}')).toEqual({
      ok: true,
      msg: { v: 1, t: 'cut', at: 17 },
    });
    expect(parseMessage(TableClientSchema, '{"v":1,"t":"addBot","seat":4,"style":"hard"}').ok).toBe(true);
    const chat = parseMessage(SpaceClientSchema, '{"v":1,"t":"chat","text":"  สวัสดี  ","scope":"all"}');
    expect(chat.ok && chat.msg.t === 'chat' && chat.msg.text).toBe('สวัสดี');
    const state = {
      v: 1,
      t: 'state',
      zone: 'whisper',
      status: 'free',
      mic: true,
      cam: false,
      share: false,
      sit: false,
      lock: true,
      call: false,
    };
    expect(parseMessage(SpaceClientSchema, JSON.stringify(state)).ok).toBe(true);
    const stroke = { v: 1, t: 'wb.stroke', stroke: { c: 1, w: 4, e: false, p: [0, 0, 500, 1000] } };
    expect(parseMessage(SpaceClientSchema, JSON.stringify(stroke)).ok).toBe(true);
  });

  it('validates meeting room messages', () => {
    const ok = (o: object) => parseMessage(SpaceClientSchema, JSON.stringify({ v: 1, ...o })).ok;
    expect(ok({ t: 'mt.start', shuffle: true, secs: 90 })).toBe(true);
    expect(ok({ t: 'mt.start', shuffle: true, secs: 45 })).toBe(false);
    for (const t of ['mt.next', 'mt.skip', 'mt.join', 'mt.end', 'mt.hands.clear', 'mt.wb.clear', 'mt.wb.sync'])
      expect(ok({ t })).toBe(true);
    // updates are several lines and may leave fields empty, but no other control characters
    expect(ok({ t: 'mt.update', yesterday: 'ทำ A\nทำ B', today: '', blockers: '' })).toBe(true);
    expect(ok({ t: 'mt.update', yesterday: 'a\u0007', today: '', blockers: '' })).toBe(false);
    expect(ok({ t: 'mt.update', yesterday: 'x'.repeat(301), today: '', blockers: '' })).toBe(false);
    expect(ok({ t: 'mt.add', list: 'todo', text: 'แก้บั๊ก', who: 'บอย' })).toBe(true);
    expect(ok({ t: 'mt.add', list: 'notes', text: 'แก้บั๊ก', who: '' })).toBe(false);
    expect(ok({ t: 'mt.add', list: 'agenda', text: ' ', who: '' })).toBe(false);
    expect(ok({ t: 'mt.done', id: 3, done: true })).toBe(true);
    expect(ok({ t: 'mt.del', id: 0 })).toBe(false);
    expect(ok({ t: 'mt.hand', up: true })).toBe(true);
    expect(ok({ t: 'mt.config', daily: '09:30', days: [1, 2, 3, 4, 5], turnSecs: 120 })).toBe(true);
    expect(ok({ t: 'mt.config', daily: '', days: [], turnSecs: 60 })).toBe(true);
    expect(ok({ t: 'mt.config', daily: '9:30', days: [], turnSecs: 60 })).toBe(false);
    expect(ok({ t: 'mt.config', daily: '09:30', days: [7], turnSecs: 60 })).toBe(false);
    expect(ok({ t: 'mt.stroke', stroke: { c: 0, w: 2, e: false, p: [1, 2] } })).toBe(true);
    expect(ok({ t: 'mt.chat', text: 'สวัสดีทุกคน' })).toBe(true);
    expect(ok({ t: 'mt.chat', text: '  ' })).toBe(false);
    expect(ok({ t: 'mt.chat', text: 'x'.repeat(501) })).toBe(false);
    expect(ok({ t: 'mt.chat.sync' })).toBe(true);
  });

  it('accepts WebRTC signals up to the house frame limit', () => {
    const sdp = `v=0\r\n${'a=x\r\n'.repeat(2000)}`;
    const msg = JSON.stringify({ v: 1, t: 'rtc', to: 3, data: { kind: 'sdp', type: 'offer', sdp } });
    expect(msg.length).toBeGreaterThan(MAX_MESSAGE_BYTES);
    expect(parseMessage(SpaceClientSchema, msg, MAX_SPACE_MESSAGE_BYTES).ok).toBe(true);
    expect(parseMessage(SpaceClientSchema, msg).ok).toBe(false);
    const ice = { v: 1, t: 'rtc', to: 3, data: { kind: 'ice', candidate: { candidate: 'candidate:1', sdpMid: '0' } } };
    expect(parseMessage(SpaceClientSchema, JSON.stringify(ice)).ok).toBe(true);
  });

  it('rejects wrong versions, unknown types, bad ranges, bad JSON, control characters and oversized frames', () => {
    expect(parseMessage(TableClientSchema, '{"v":2,"t":"draw"}').ok).toBe(false);
    expect(parseMessage(TableClientSchema, '{"v":1,"t":"hack"}').ok).toBe(false);
    expect(parseMessage(TableClientSchema, '{"v":1,"t":"cut","at":52}').ok).toBe(false);
    expect(parseMessage(TableClientSchema, '{"v":1,"t":"bet","amount":1.5}').ok).toBe(false);
    expect(parseMessage(SpaceClientSchema, '{"v":1,"t":"chat","text":"   ","scope":"all"}').ok).toBe(false);
    expect(parseMessage(SpaceClientSchema, '{"v":1,"t":"chat","text":"a\\u0000b","scope":"all"}').ok).toBe(false);
    expect(parseMessage(SpaceClientSchema, '{"v":1,"t":"state","zone":"<script>"}').ok).toBe(false);
    expect(parseMessage(SpaceClientSchema, '{"v":1,"t":"throw","item":"egg","to":0}').ok).toBe(false);
    const big = { v: 1, t: 'wb.stroke', stroke: { c: 1, w: 4, e: false, p: Array(402).fill(1) } };
    expect(parseMessage(SpaceClientSchema, JSON.stringify(big), MAX_SPACE_MESSAGE_BYTES).ok).toBe(false);
    expect(parseMessage(SpaceClientSchema, 'not json')).toEqual({ ok: false, error: 'bad_json' });
    expect(parseMessage(SpaceClientSchema, 'x'.repeat(MAX_MESSAGE_BYTES + 1))).toEqual({
      ok: false,
      error: 'too_large',
    });
  });
});

describe('profiles', () => {
  it('validates names and looks', () => {
    expect(v.safeParse(NameSchema, '  ต้น  ').output).toBe('ต้น');
    expect(v.safeParse(NameSchema, '').success).toBe(false);
    expect(v.safeParse(NameSchema, 'x'.repeat(25)).success).toBe(false);
    expect(v.safeParse(NameSchema, 'a\u0007').success).toBe(false);
    expect(v.safeParse(LookSchema, { skin: 0, hair: 7, style: 'bun', shirt: 11, pattern: 'flower' }).success).toBe(
      true,
    );
    expect(v.safeParse(LookSchema, { skin: 6, hair: 0, style: 'bun', shirt: 0, pattern: 'none' }).success).toBe(false);
  });
});

describe('binary movement', () => {
  it('round-trips moves and relays', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 4095 }),
        fc.integer({ min: 0, max: 4095 }),
        fc.constantFrom(...DIRS),
        fc.integer({ min: 0, max: 65535 }),
        (x, y, dir, sid) => {
          expect(decodeMove(encodeMove({ x, y, dir }))).toEqual({ x, y, dir });
          expect(decodeRelay(encodeRelay(sid, { x, y, dir }))).toEqual({ sid, x, y, dir });
        },
      ),
    );
  });

  it('clamps out-of-range coordinates and rejects malformed frames', () => {
    expect(decodeMove(encodeMove({ x: -20, y: 99_999.6, dir: 'up' }))).toEqual({ x: 0, y: 4095, dir: 'up' });
    expect(decodeMove(new Uint8Array([2, 0, 0, 0, 0, 0]))).toBeNull();
    expect(decodeMove(new Uint8Array([1, 0, 0, 0, 0, 9]))).toBeNull();
    expect(decodeRelay(new Uint8Array([1, 0, 0, 0]))).toBeNull();
  });
});
