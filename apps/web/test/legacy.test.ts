import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BOARD_SET_GAMES, LEGACY_ALL, LEGACY_V1, LEGACY_V2 } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import {
  DECOR,
  DECOR_BY_ID,
  decorFacing,
  decorFrame,
  decorPic,
  decorSize,
  decorSolid,
  decorSolids,
  decorStyle,
  decorUse,
  decorViews,
} from '../src/art/decor';
import { gameHit, gameNear, gameSeats } from '../src/art/game-set';

// the first house's own furniture: placed once in every house (packages/protocol/src/legacy.ts), drawn from the
// catalog like any piece, some from picture files of their own
const png = (url: string) => {
  const b = readFileSync(join(__dirname, '..', url.replace(/\?.*$/, '')));
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
};

describe('the house furniture set against the catalog', () => {
  it('every piece is a catalog item, with a picture that is where the item says (a view that exists)', () => {
    for (const p of LEGACY_ALL) {
      const d = DECOR_BY_ID.get(p.item);
      expect(d, `${p.item} is in the catalog`).toBeTruthy();
      expect(p.turn ?? 0, p.item).toBeLessThan(1 + (d?.turns?.length ?? 0));
    }
  });

  it('the pictures in files of their own are as big as the catalog says, and each view lies inside its file', () => {
    const own = DECOR.filter((d) => d.own);
    expect(own.length).toBeGreaterThan(10);
    for (const d of own) {
      const f = png(d.own!.src);
      expect({ id: d.id, w: d.own!.w, h: d.own!.h }).toEqual({ id: d.id, ...f });
      for (let t = 0; t < 1 + (d.turns?.length ?? 0); t++) {
        const pic = decorPic(d, t);
        expect(pic.x + pic.w, `${d.id} view ${t}`).toBeLessThanOrEqual(f.w);
        expect(pic.y + pic.h, `${d.id} view ${t}`).toBeLessThanOrEqual(f.h);
      }
      // a catalog tile shows it from its own file
      expect(decorStyle(d, 2).backgroundImage).toContain(d.own!.src);
    }
  });

  it('the pieces sit where the old map had them: on the floor or the back wall of the first house', () => {
    for (const p of LEGACY_ALL) {
      const d = DECOR_BY_ID.get(p.item)!;
      const pic = decorPic(d, p.turn ?? 0);
      expect(p.x, p.item).toBeGreaterThanOrEqual(80);
      expect(p.x + pic.w, p.item).toBeLessThanOrEqual(624);
      expect(p.y, p.item).toBeLessThanOrEqual(352);
      expect(p.y - pic.h, p.item).toBeGreaterThanOrEqual(d.kind === 'wall' ? 4 : 64);
    }
  });

  it('the clothes line, bikes, stove and kitchen keep the old solids; the stools and chairs are flat and walked over', () => {
    const line = DECOR_BY_ID.get('legacy-clothesline')!;
    // two posts, nothing between them: a person can walk under the line
    expect(decorSolids(line, 164, 245)).toEqual([
      [167, 237, 5, 7],
      [243, 237, 5, 7],
    ]);
    expect(decorSolid(line, 164, 245)).toEqual([167, 237, 81, 7]);
    expect(decorSolids(DECOR_BY_ID.get('legacy-stove')!, 183, 298)).toEqual([[185, 280, 22, 16]]);
    expect(decorSolids(DECOR_BY_ID.get('legacy-bike-red')!, 456, 319)).toEqual([[457, 307, 44, 11]]);
    expect(decorSolids(DECOR_BY_ID.get('legacy-bike-green')!, 456, 347)).toEqual([[457, 335, 44, 11]]);
    for (const id of ['legacy-stool-red', 'legacy-stool-blue', 'legacy-zaisu', 'legacy-slippers'])
      expect(decorSolids(DECOR_BY_ID.get(id)!, 100, 100), id).toEqual([]);
  });

  it('the stools and the whisper chairs are seats: a normal sit, the chairs facing each other', () => {
    for (const id of ['legacy-stool-red', 'legacy-stool-blue', 'legacy-zaisu']) {
      const d = DECOR_BY_ID.get(id)!;
      expect(decorUse(d), id).toBe('sit');
    }
    const z = DECOR_BY_ID.get('legacy-zaisu')!;
    expect(decorFacing(z, 0, false)).toBe('right');
    expect(decorFacing(z, 1, false)).toBe('left');
    // turning flips between the two chairs
    expect(decorViews(z).map((v) => v.face)).toEqual(['left', 'right']);
  });
});

describe('the game spots and the fans (LEGACY_V2)', () => {
  const at = (id: string) => LEGACY_V2.find((p) => p.item === id)!;
  const item = (id: string) => DECOR_BY_ID.get(id)!;

  it('are three game spots bound to the lawn tables and two fans, all in the catalog, and the server knows which game each plays', () => {
    expect(LEGACY_V2.map((p) => [p.item, p.game ?? null])).toEqual([
      ['legacy-xo-set', 'xo'],
      ['legacy-pok-set', 'pokdeng'],
      ['legacy-dummy-set', 'dummy'],
      ['legacy-fan', null],
      ['legacy-fan', null],
    ]);
    for (const p of LEGACY_V2) expect(DECOR_BY_ID.has(p.item), p.item).toBe(true);
    for (const id of ['legacy-xo-set', 'legacy-pok-set', 'legacy-dummy-set'])
      expect(BOARD_SET_GAMES[id], id).toBe(item(id).gameSet!.game);
    for (const p of LEGACY_V2.filter((q) => q.game)) expect(BOARD_SET_GAMES[p.item], p.item).toBe(p.game);
    expect(LEGACY_ALL).toHaveLength(LEGACY_V1.length + LEGACY_V2.length);
  });

  it('keep the old pictures and places: the files that were drawn into the map, at the corners where they were drawn', () => {
    // the pok mat was drawn at (127, 111), the cot at (303, 110), the easel from y = 303 - 42 + 1 = 262 at x = 299
    expect(at('legacy-pok-set')).toMatchObject({ x: 127, y: 111 + 84 });
    expect(at('legacy-dummy-set')).toMatchObject({ x: 303, y: 110 + 46 });
    expect(at('legacy-xo-set')).toMatchObject({ x: 299, y: 262 + 42 });
    expect(decorSize(item('legacy-pok-set'))).toEqual({ w: 114, h: 84 });
    expect(decorSize(item('legacy-dummy-set'))).toEqual({ w: 98, h: 46 });
    expect(decorSize(item('legacy-xo-set'))).toEqual({ w: 75, h: 42 });
    // the fans: 16 x 26 pictures drawn from (x - 1, base - 25)
    expect(at('legacy-fan')).toMatchObject({ x: 237, y: 133 });
    expect(LEGACY_V2.filter((p) => p.item === 'legacy-fan')[1]).toMatchObject({ x: 565, y: 105 });
    expect(item('legacy-fan').anim).toEqual({ frames: 2, ms: 45 });
    // the blades turn: the picture alternates between its two views every 45 ms, as the old drawing did
    const fan = item('legacy-fan');
    expect([0, 44, 45, 89, 90, 135].map((t) => decorFrame(fan, t))).toEqual([0, 0, 1, 1, 0, 1]);
    expect(decorFrame(item('legacy-pok-set'), 1234)).toBe(0);
  });

  it('block walking where the old map did: the easel and chair feet, the cot, the pok card table; the fans block nothing', () => {
    const xo = at('legacy-xo-set');
    expect(decorSolids(item('legacy-xo-set'), xo.x, xo.y)).toEqual([
      [315, 282, 44, 20],
      [301, 286, 12, 6],
      [362, 286, 12, 6],
    ]);
    const cot = at('legacy-dummy-set');
    expect(decorSolids(item('legacy-dummy-set'), cot.x, cot.y)).toEqual([[304, 112, 96, 40]]);
    const pok = at('legacy-pok-set');
    // a flat mat that is walked over, apart from the table
    expect(item('legacy-pok-set').kind).toBe('floor');
    expect(decorSolids(item('legacy-pok-set'), pok.x, pok.y)).toEqual([[170, 141, 28, 22]]);
    for (const f of LEGACY_V2.filter((p) => p.item === 'legacy-fan'))
      expect(decorSolids(item('legacy-fan'), f.x, f.y)).toEqual([]);
  });

  it('have their seats beside the pictures: the XO chairs face each other, the four cushions the table, the cot has four places', () => {
    const xo = at('legacy-xo-set');
    const xoSeats = gameSeats(item('legacy-xo-set').gameSet!, 42, xo);
    const l = xoSeats[0]!;
    const r = xoSeats[1]!;
    expect([l.seat, l.dir, r.seat, r.dir]).toEqual([0, 'right', 1, 'left']);
    // the chairs lie inside the picture, left and right of the easel
    expect(l.box[0]).toBeGreaterThanOrEqual(xo.x);
    expect(r.box[0] + r.box[2]).toBeLessThanOrEqual(xo.x + 75);
    expect(l.x).toBeLessThan(r.x);
    const pok = at('legacy-pok-set');
    const seats = gameSeats(item('legacy-pok-set').gameSet!, 84, pok);
    expect(seats.map((s) => [s.seat, s.dir])).toEqual([
      [0, 'up'],
      [1, 'right'],
      [2, 'down'],
      [3, 'left'],
    ]);
    // the bottom cushion is where the old spot was (184, 186): the same column, a few rows above
    expect(seats[0]!.x).toBe(184);
    expect(Math.abs(seats[0]!.y - 186)).toBeLessThan(12);
    // every sitter is drawn over the piece, and none stands inside a blocking foot
    const feet = decorSolids(item('legacy-pok-set'), pok.x, pok.y);
    for (const s of seats) {
      expect(s.order).toBe('over');
      for (const f of feet) expect(s.x >= f[0] && s.x < f[0] + f[2] && s.y >= f[1] && s.y < f[1] + f[3]).toBe(false);
    }
    const cot = at('legacy-dummy-set');
    const places = gameSeats(item('legacy-dummy-set').gameSet!, 46, cot);
    expect(places.map((s) => s.seat)).toEqual([0, 1, 2, 3]);
    // in front of the cot's solid (its bottom is 152) and inside its width
    for (const s of places) {
      expect(s.y).toBeGreaterThanOrEqual(156);
      expect(s.x).toBeGreaterThan(cot.x);
      expect(s.x).toBeLessThan(cot.x + 98);
    }
  });

  it('open the card only where it says: the whole easel and cot, but on the mat only the cushions and the table', () => {
    const pok = at('legacy-pok-set');
    const def = item('legacy-pok-set').gameSet!;
    // the bottom cushion and the card table
    expect(gameHit(def, 84, pok, 184, 175)).toBe(true);
    expect(gameHit(def, 84, pok, 184, 150)).toBe(true);
    // bare mat, left and right of the table, and beyond the picture
    expect(gameHit(def, 84, pok, 140, 120)).toBe(false);
    expect(gameHit(def, 84, pok, 230, 190)).toBe(false);
    const xo = item('legacy-xo-set').gameSet!;
    expect(gameHit(xo, 42, at('legacy-xo-set'), 330, 280)).toBe(true);
    // walking up to the easel's front, where the old spot (342, 304) was
    expect(gameNear(xo, 75, at('legacy-xo-set'), 342, 304)).toBe(true);
    expect(gameNear(xo, 75, at('legacy-xo-set'), 342, 340)).toBe(false);
    // the dummy cot's old spot (330, 160)
    expect(gameNear(item('legacy-dummy-set').gameSet!, 98, at('legacy-dummy-set'), 330, 160)).toBe(true);
    // the pok mat: stopping in front of the bottom cushion, not crossing the middle of the mat
    expect(gameNear(def, 114, pok, 184, 186)).toBe(true);
    expect(gameNear(def, 114, pok, 150, 150)).toBe(false);
  });
});
