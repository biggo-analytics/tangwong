import { THROW_ITEMS } from '@tangwong/game-sdk';
import { describe, expect, it } from 'vitest';
import {
  decodeEmote,
  decodeEmoteRelay,
  decodeTable,
  decodeThrow,
  decodeThrowRelay,
  decodeValue,
  EMOTE_LIST,
  EMOTES,
  encodeEmote,
  encodeEmoteRelay,
  encodeTable,
  encodeThrow,
  encodeThrowRelay,
  encodeValue,
  MAX_MESSAGE_BYTES,
  OP_EMOTE,
  OP_TABLE,
  OP_THROW,
  parseMessage,
  parseValue,
  SpaceClientSchema,
} from '../src';

describe('binary throw and emote', () => {
  it('round-trip every item and emote, both ways', () => {
    for (const item of THROW_ITEMS) {
      expect(decodeThrow(encodeThrow({ item, to: 513 }))).toEqual({ item, to: 513 });
      expect(decodeThrowRelay(encodeThrowRelay({ from: 7, to: 65_535, item }))).toEqual({ from: 7, to: 65_535, item });
    }
    for (const e of EMOTES) {
      expect(decodeEmote(encodeEmote(e))).toBe(e);
      expect(decodeEmoteRelay(encodeEmoteRelay(300, e))).toEqual({ sid: 300, e });
    }
  });

  it('the emote list matches the schema list', () => {
    expect([...EMOTE_LIST]).toEqual([...EMOTES]);
  });

  it('agrees with the JSON schema on what is valid', () => {
    const json = parseMessage(SpaceClientSchema, '{"v":1,"t":"throw","item":"egg","to":9}');
    expect(json.ok && json.msg).toMatchObject({ t: 'throw', ...decodeThrow(encodeThrow({ item: 'egg', to: 9 }))! });
    // sid 0 does not exist; an unknown item or emote index, a wrong size or opcode are refused
    expect(decodeThrow(encodeThrow({ item: 'egg', to: 0 }))).toBeNull();
    expect(decodeThrow(new Uint8Array([OP_THROW, 9, 0, 1]))).toBeNull();
    expect(decodeThrow(new Uint8Array([OP_THROW, 0, 0, 1, 0]))).toBeNull();
    expect(decodeThrow(new Uint8Array([OP_EMOTE, 0, 0, 1]))).toBeNull();
    expect(decodeEmote(new Uint8Array([OP_EMOTE, 8]))).toBeNull();
    expect(decodeEmote(new Uint8Array([OP_EMOTE]))).toBeNull();
    expect(decodeEmoteRelay(new Uint8Array([9, 0, 1, 8]))).toBeNull();
  });
});

describe('tagged values and table frames', () => {
  const samples: unknown[] = [
    null,
    true,
    false,
    0,
    127,
    128,
    16_384,
    2 ** 40,
    -1,
    -300,
    1.5,
    '',
    'สวัสดี 🎲',
    [],
    [1, 'a', [null]],
    {},
    { t: 'bet', amount: 50, cards: ['10H', 'QS'], opts: { a: [1, 2], b: null } },
  ];

  it('round-trips JSON values', () => {
    for (const s of samples) expect(decodeValue(encodeValue(s))).toEqual(s);
  });

  it('refuses malformed input: leftovers, truncation, bad tags, repeated and prototype keys, deep nesting', () => {
    expect(decodeValue(new Uint8Array([...encodeValue(1), 0]))).toBeUndefined();
    expect(decodeValue(encodeValue('abc').slice(0, 3))).toBeUndefined();
    expect(decodeValue(new Uint8Array([99]))).toBeUndefined();
    expect(decodeValue(new Uint8Array([]))).toBeUndefined();
    // object with the key "a" twice
    expect(decodeValue(new Uint8Array([7, 2, 1, 97, 3, 1, 1, 97, 3, 2]))).toBeUndefined();
    // key "__proto__"
    const proto = [...new TextEncoder().encode('__proto__')];
    expect(decodeValue(new Uint8Array([7, 1, proto.length, ...proto, 0]))).toBeUndefined();
    // invalid UTF-8 in a string
    expect(decodeValue(new Uint8Array([5, 1, 0xff]))).toBeUndefined();
    // an array that claims more items than there are bytes
    expect(decodeValue(new Uint8Array([6, 0xff, 0x7f, 0]))).toBeUndefined();
    // nesting beyond the limit
    let deep: unknown = 1;
    for (let i = 0; i < 12; i++) deep = [deep];
    expect(() => encodeValue(deep)).toThrow();
    expect(
      decodeValue(new Uint8Array([...Array(12).fill(6, 0), 0].flatMap((x, i) => (i < 12 ? [6, 1] : [x])))),
    ).toBeUndefined();
  });

  it('table frames carry the message and only a plain object', () => {
    const msg = { t: 'bet', amount: 20 };
    const frame = encodeTable(msg);
    expect(frame[0]).toBe(OP_TABLE);
    expect(decodeTable(frame)).toEqual(msg);
    expect(decodeTable(new Uint8Array([OP_TABLE, ...encodeValue([1])]))).toBeNull();
    expect(decodeTable(new Uint8Array([OP_TABLE]))).toBeNull();
    expect(decodeTable(new Uint8Array([1, ...encodeValue(msg)]))).toBeNull();
    // smaller than the JSON text of the same message
    expect(frame.length).toBeLessThan(JSON.stringify({ v: 1, ...msg }).length);
  });

  it('parseValue applies the same size limit and schema as parseMessage', () => {
    const big = { v: 1, t: 'chat', text: 'x'.repeat(MAX_MESSAGE_BYTES) };
    const schema = SpaceClientSchema;
    expect(parseValue(schema, big)).toEqual({ ok: false, error: 'too_large' });
    expect(parseMessage(schema, JSON.stringify(big))).toEqual({ ok: false, error: 'too_large' });
    const ok = { v: 1, t: 'emote', e: 'wave' };
    expect(parseValue(schema, ok)).toEqual(parseMessage(schema, JSON.stringify(ok)));
    const bad = { v: 1, t: 'emote', e: 'nope' };
    expect(parseValue(schema, bad).ok).toBe(false);
  });
});
