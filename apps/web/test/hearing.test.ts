import { describe, expect, it, vi } from 'vitest';
import { capWanted, hearsByPlace, nearestVoice, throwIsMine, voiceGain, whoHearsMe } from '../src/world/hearing';

// Exercise the offline reference here. Compiled-module parity lives in world-wasm.test.ts.
vi.mock('../src/lib/browser-wasm', () => ({ worldWasm: () => undefined }));

const rule = (myZone: string, theirZone: string, inCircle: boolean, nearRoom: boolean) =>
  hearsByPlace({ myZone, theirZone, inCircle, nearRoom });

describe('who hears whom by place', () => {
  it('a whole-room room: everyone inside hears each other at any distance, nobody outside', () => {
    expect(rule('rm1', 'rm1', true, false)).toBe(true);
    expect(rule('rm1', 'rm1', false, false)).toBe(true);
    expect(rule('rm1', 'yard', true, false)).toBe(false);
    expect(rule('yard', 'rm1', true, false)).toBe(false);
    expect(rule('rm1', 'rm2', true, false)).toBe(false);
  });
  it('a "near" room: same room and inside the circle hears; same room outside the circle does not; outside the room does not', () => {
    expect(rule('rm1', 'rm1', true, true)).toBe(true);
    expect(rule('rm1', 'rm1', false, true)).toBe(false);
    expect(rule('rm1', 'yard', true, true)).toBe(false);
    expect(rule('yard', 'rm1', true, true)).toBe(false);
  });
  it('the open house and the whisper and meeting rooms are as before', () => {
    expect(rule('yard', 'yard', true, false)).toBe(true);
    expect(rule('yard', 'yard', false, false)).toBe(false);
    expect(rule('whisper', 'whisper', false, false)).toBe(true);
    expect(rule('meet', 'meet', false, false)).toBe(true);
    expect(rule('meet', 'yard', true, false)).toBe(false);
  });
});

it('uses the same real session ID to break ties, independent of local identity and insertion order', () => {
  const a = { sid: 7, x: 0, y: 0 };
  const b = { ...a, sid: 2 };
  const c = { ...a, sid: 5 };
  expect(nearestVoice(a, [a])).toBeNull();
  for (const all of [
    [a, b, c],
    [c, a, b],
    [b, c, a],
  ]) {
    expect(nearestVoice(a, all)).toBe(b.sid);
    expect(nearestVoice(b, all)).toBe(c.sid);
    expect(nearestVoice(c, all)).toBe(b.sid);
  }
  expect(nearestVoice(a, [a, { ...b, x: 1 }, c])).toBe(c.sid);
});

describe('the cap on voice links', () => {
  const people = (n: number) => new Set(Array.from({ length: n }, (_, i) => i + 1));
  const near = (sid: number) => ({ sharing: false, dist: sid * 10 });

  it('keeps everyone while the mesh is small (8 people is 7 links, under the cap of 8)', () => {
    expect([...capWanted(people(7), near, new Set(), 8)]).toHaveLength(7);
    expect([...capWanted(people(8), near, new Set(), 8)]).toHaveLength(8);
  });

  it('past the cap keeps screen sharers, then links already up, then the nearest', () => {
    const info = (sid: number) => ({ sharing: sid === 12, dist: sid * 10 });
    const keep = capWanted(people(12), info, new Set([9, 10]), 8);
    expect(keep.size).toBe(8);
    expect(keep.has(12)).toBe(true); // sharing
    expect(keep.has(9) && keep.has(10)).toBe(true); // already linked, although far
    expect([1, 2, 3, 4, 5].every((s) => keep.has(s))).toBe(true);
    expect(keep.has(6)).toBe(false);
  });

  it('connects distant speakers even with eight warm links or a closer share', () => {
    const wanted = people(9);
    const keep = capWanted(wanted, (sid) => ({ sharing: sid === 1, dist: sid }), people(8), 8, new Set([9, 10]));
    expect(keep.size).toBe(8);
    expect(keep.has(9)).toBe(true);
    expect(keep.has(1)).toBe(true);
    expect(keep.has(10)).toBe(false); // SFU-routed or outside this audience
  });

  it('covers all 90 incoming directions in a ten-person conversation', () => {
    for (const me of people(10)) {
      const others = people(10);
      others.delete(me);
      expect(capWanted(others, near, new Set(), 8, others)).toEqual(others);
    }
  });

  it('does not flap: a person who becomes a little nearer does not take the place of a working link', () => {
    const linked = new Set([1, 2, 3, 4, 5, 6, 7, 8]);
    const first = capWanted(people(10), near, linked, 8);
    // 9 walks nearer than 8
    const moved = (sid: number) => ({ sharing: false, dist: sid === 9 ? 5 : sid * 10 });
    const second = capWanted(people(10), moved, linked, 8);
    expect([...second].sort()).toEqual([...first].sort());
  });

  it('is the same whatever order the wanted set was filled in', () => {
    const a = capWanted(new Set([5, 3, 9, 1, 7, 2, 8, 4, 6, 10]), near, new Set(), 8);
    const b = capWanted(new Set([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]), near, new Set(), 8);
    expect([...a].sort()).toEqual([...b].sort());
  });
});

describe('voiceGain', () => {
  it('plays everyone who is heard at full level, near the middle of the circle or at its edge alike', () => {
    expect(voiceGain({ hear: true, call: false })).toBe(1);
    expect(voiceGain({ hear: false, call: true })).toBe(1);
  });
  it('plays nobody who is not heard', () => {
    expect(voiceGain({ hear: false, call: false })).toBe(0);
  });
});

describe('throwIsMine', () => {
  it('gives the throw sound to the thrower and to the person hit only', () => {
    expect(throwIsMine({ fromMe: true, toMe: false })).toBe(true);
    expect(throwIsMine({ fromMe: false, toMe: true })).toBe(true);
    expect(throwIsMine({ fromMe: false, toMe: false })).toBe(false);
  });
});

describe('whoHearsMe', () => {
  const roster = [
    { sid: 1, call: false },
    { sid: 2, call: false },
    { sid: 3, call: true },
    { sid: 4, call: true },
  ];
  it('shows only the people the world plays for me, not everyone in the house', () => {
    expect(whoHearsMe(roster, [2], false).map((p) => p.sid)).toEqual([2]);
    expect(whoHearsMe(roster, [], false)).toEqual([]);
  });
  it('adds the others in the call while I am in it, and not otherwise', () => {
    expect(whoHearsMe(roster, [1], true).map((p) => p.sid)).toEqual([1, 3, 4]);
    expect(whoHearsMe(roster, [1], false).map((p) => p.sid)).toEqual([1]);
  });
});
