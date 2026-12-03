import { describe, expect, it } from 'vitest';
import {
  BOARD_SETS,
  boardCanvas,
  marksOf,
  SET,
  SET_FEET,
  SET_NAME,
  setCanvas,
  setGameOf,
  setSeat,
  setSeats,
  setTag,
  shrinkSprite,
} from '../src/art/board-set';
import { DECOR_BY_ID, DECOR_CATS, decorSize, decorSolids, searchDecor } from '../src/art/decor';
import { SPY_FEET, SPY_TAG_UP, spySeats } from '../src/art/spy-set';
import { seatPose } from '../src/world/seat';

describe('seats of a board-game set', () => {
  it('are two side chairs, 14 rows above the table bottom: the left faces right, the right faces left', () => {
    const [l, r] = setSeats({ x: 100, y: 200 });
    // chair top at table row 4: chair bottom = base - (39 - 4 - 21) = base - 14
    expect(l.box).toEqual([100, 200 - 14 - 21, 13, 21]);
    expect(r.box).toEqual([161, 200 - 14 - 21, 13, 21]);
    expect(l.dir).toBe('right');
    expect(r.dir).toBe('left');
    // the same pose the game gives any side chair at that place
    expect(l).toMatchObject(seatPose({ x: 100, y: 186 }, { w: 13, h: 21 }, 'right'));
    expect(r).toMatchObject(seatPose({ x: 161, y: 186 }, { w: 13, h: 21 }, 'left'));
  });

  it('are the same height on both sides and mirror each other about the middle of the set', () => {
    const [l, r] = setSeats({ x: 0, y: 100 });
    expect(l.y).toBe(r.y);
    // a sitter stands 1 px in from each chair's middle: the two spots are symmetric about x = 37
    expect(l.x + r.x).toBe(SET.w);
    expect(l.order).toBe('over');
  });

  it('follow the piece when it is moved', () => {
    const a = setSeats({ x: 0, y: 100 });
    const b = setSeats({ x: 40, y: 130 });
    expect([b[0].x - a[0].x, b[0].y - a[0].y]).toEqual([40, 30]);
    expect([b[1].x - a[1].x, b[1].y - a[1].y]).toEqual([40, 30]);
  });

  it('swap which table seat each chair is when the set is mirrored', () => {
    expect(setSeats({ x: 0, y: 100 }).map((s) => [s.side, s.seat])).toEqual([
      ['left', 0],
      ['right', 1],
    ]);
    expect(setSeats({ x: 0, y: 100, flip: true }).map((s) => [s.side, s.seat])).toEqual([
      ['left', 1],
      ['right', 0],
    ]);
    expect(setSeat({ x: 0, y: 100, flip: true }, 0).side).toBe('right');
    expect(setSeat({ x: 0, y: 100 }, 1).side).toBe('right');
  });
});

describe('the sets as furniture', () => {
  it('are four catalog pieces in their own "เกมกระดาน" category, 74 x 42 px, with feet under the table and chairs', () => {
    expect(DECOR_CATS.boardgame).toBe('เกมกระดาน');
    expect(BOARD_SETS.map((s) => s.id)).toEqual(['board-xo', 'board-hos', 'board-chess', 'board-makruk']);
    for (const s of BOARD_SETS) {
      const d = DECOR_BY_ID.get(s.id)!;
      expect(d.cat).toBe('boardgame');
      expect(d.boardSet).toBe(s.game);
      expect(decorSize(d)).toEqual({ w: 74, h: 42 });
      expect(s.id).toMatch(/^[a-z0-9-]{1,40}$/);
    }
    // the spy sofa set and the first house's three game spots (legacy-*-set) are in the same category, after the board sets
    expect(searchDecor('', 'boardgame').map((d) => d.id)).toEqual([
      'board-xo',
      'board-hos',
      'board-chess',
      'board-makruk',
      'spy-set',
      'legacy-xo-set',
      'legacy-pok-set',
      'legacy-dummy-set',
    ]);
    expect(searchDecor('chess').some((d) => d.id === 'board-chess')).toBe(true);
    expect(searchDecor('หมากรุกไทย').map((d) => d.id)).toEqual(['board-makruk']);
    expect(setGameOf('board-makruk')).toBe('makruk');
    expect(SET_NAME.makruk).toBe('หมากรุกไทย');
  });

  it('block walking at the table and at each chair, nowhere else', () => {
    const d = DECOR_BY_ID.get('board-chess')!;
    const feet = decorSolids(d, 100, 200);
    expect(feet).toHaveLength(SET_FEET.length);
    // the table's bottom 6 rows
    expect(feet[0]).toEqual([114, 194, 46, 6]);
    // a chair's foot is its own bottom 6 rows, 14 above the table bottom
    const [l] = setSeats({ x: 100, y: 200 });
    expect(feet[1]).toEqual([100, l.box[1] + l.box[3] - 6, 13, 6]);
  });
});

describe('the position strings', () => {
  it('read xo, hos, chess and makruk, and an unknown or empty string is an empty board', () => {
    expect(marksOf('xo', '120000000').slice(0, 3)).toEqual([{ kind: 'X' }, { kind: 'O' }, null]);
    expect(marksOf('hos', `1234${'0'.repeat(60)}`).slice(0, 4)).toEqual([
      { kind: 'man', side: 0, king: false },
      { kind: 'man', side: 1, king: false },
      { kind: 'man', side: 0, king: true },
      { kind: 'man', side: 1, king: true },
    ]);
    expect(marksOf('chess', `rnbqkbnr${'.'.repeat(56)}`)[4]).toEqual({ kind: 'chess', sq: 'k' });
    expect(marksOf('chess', null).every((m) => m === null)).toBe(true);
    // หมากรุกไทย: ขุน and เม็ด of each side, a เบี้ยหงาย; chess letters (b, q) are not makruk pieces
    const mk = marksOf('makruk', `rnsmksnrFfbq${'.'.repeat(52)}`);
    expect([mk[3], mk[4], mk[8], mk[9], mk[10], mk[11]]).toEqual([
      { kind: 'makruk', sq: 'm' },
      { kind: 'makruk', sq: 'k' },
      { kind: 'makruk', sq: 'F' },
      { kind: 'makruk', sq: 'f' },
      null,
      null,
    ]);
    expect(marksOf('xo', 'short').every((m) => m === null)).toBe(true);
    expect(marksOf('hos', undefined)).toHaveLength(64);
  });
});

describe('the mini-board renderers', () => {
  it('draw a 32 px board for every game, idle or live', () => {
    for (const game of ['xo', 'hos', 'chess', 'makruk'] as const) {
      const idle = boardCanvas(game);
      expect([idle.width, idle.height]).toEqual([32, 32]);
    }
    expect(boardCanvas('xo', '120000000').width).toBe(32);
    expect(boardCanvas('hos', `1${'0'.repeat(63)}`).width).toBe(32);
    expect(boardCanvas('chess', `r${'.'.repeat(63)}`).width).toBe(32);
    // a live หมากรุกไทย board keeps room above for the tall pieces of the top row
    const live = boardCanvas('makruk', 'rnsmksnr........pppppppp................PPPPPPPP........RNSKMSNR');
    expect(live.width).toBe(32);
    expect(live.height).toBeGreaterThan(32);
    expect(live.height).toBeLessThanOrEqual(32 + SET.head);
  });

  it('draw the whole set 74 px wide and 42 high, the same picture again from the cache', () => {
    const atlas = document.createElement('canvas');
    const pics = { table: { x: 0, y: 299, w: 46, h: 39 }, chair: { x: 98, y: 1375, w: 13, h: 21 } };
    const a = setCanvas('xo', atlas, pics);
    expect([a.width, a.height]).toEqual([SET.w, SET.h]);
    expect(setCanvas('xo', atlas, pics)).toBe(a);
    // a live position is another picture
    expect(setCanvas('xo', atlas, pics, '120000000')).not.toBe(a);
    expect(setCanvas('xo', atlas, pics, '120000000')).toBe(setCanvas('xo', atlas, pics, '120000000'));
  });

  it('shrink a sprite by blocks to the size asked for', () => {
    const src = document.createElement('canvas');
    src.width = 16;
    src.height = 28;
    const out = shrinkSprite(src, 5);
    expect([out.width, out.height]).toEqual([3, 6]);
  });
});

describe('the tag over a set', () => {
  const t = (live: boolean, names: string[], seats = 2) => ({ live, players: names.map((name) => ({ name })), seats });
  it('says who plays, who waits, and nothing for an empty table', () => {
    expect(setTag(undefined)).toBeNull();
    expect(setTag(t(false, []))).toBeNull();
    expect(setTag(t(false, ['ต้น']))).toBe('รอคู่ (1/2)');
    expect(setTag(t(false, ['ต้น', 'แพรว']))).toBe('พร้อมเล่น · ต้น กับ แพรว');
    expect(setTag(t(true, ['ต้น', 'ไอ้ด่าง']))).toBe('กำลังเล่น · ต้น กับ ไอ้ด่าง');
  });
  it('names the first two players and counts the rest of a big table', () => {
    expect(setTag(t(true, ['มะลิ', 'ต้น', 'a', 'b', 'c', 'd', 'e', 'f'], 8))).toBe('กำลังเล่น · มะลิ กับ ต้น +6 คน');
    expect(setTag(t(true, ['มะลิ', 'ต้น', 'a'], 8))).toBe('กำลังเล่น · มะลิ กับ ต้น +1 คน');
    expect(setTag(t(false, ['มะลิ', 'ต้น'], 8))).toBe('รอเพื่อน (2/8)');
    expect(setTag(t(false, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], 8))).toBe('พร้อมเล่น · a กับ b +6 คน');
  });
  it('shortens a long name', () => {
    expect(setTag(t(true, ['ชื่อยาวมากมายเหลือเกินจริง', 'B']))).toBe('กำลังเล่น · ชื่อยาวมากม… กับ B');
    expect(setTag(t(true, ['สิบตัวพอดีนะ', 'B']))).toBe('กำลังเล่น · สิบตัวพอดีนะ กับ B');
  });
});

describe('the spy sofa set', () => {
  it('is one catalog piece in the board-game tab, 94 x 82 px (six tiles square), bound to the spy game', () => {
    const d = DECOR_BY_ID.get('spy-set')!;
    expect(d.cat).toBe('boardgame');
    expect(d.boardSet).toBe('spy');
    expect(decorSize(d)).toEqual({ w: 94, h: 82 });
    expect(Math.ceil(d.w / 16)).toBe(6);
    expect(Math.ceil(d.h / 16)).toBe(6);
    expect(setGameOf('spy-set')).toBe('spy');
    expect(SET_NAME.spy).toBe('หาสายลับ');
  });

  it('has eight seats: two on the front sofa facing down, two behind the rear sofa facing up, two on each side sofa', () => {
    const seats = spySeats({ x: 100, y: 300 });
    expect(seats.map((s) => s.seat)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(seats.map((s) => s.dir)).toEqual(['down', 'down', 'up', 'up', 'right', 'right', 'left', 'left']);
    // everyone is drawn over the piece (the rear sofa is a layer of its own over the people behind it)
    expect(seats.every((s) => s.order === 'over')).toBe(true);
    // all inside the piece's width; the front sofa's heads reach above its top edge (the tag floats over them)
    for (const s of seats) {
      expect(s.x).toBeGreaterThanOrEqual(100);
      expect(s.x).toBeLessThanOrEqual(194);
      // the click box of each seat lies on the piece
      expect(s.box[0]).toBeGreaterThanOrEqual(100);
      expect(s.box[1]).toBeGreaterThanOrEqual(300 - 82);
      expect(s.box[1] + s.box[3]).toBeLessThanOrEqual(300);
    }
    expect(Math.min(...seats.map((s) => s.y)) - 27).toBeLessThan(300 - 82);
    expect(SPY_TAG_UP).toBeGreaterThan(10);
    // two sitters on a side sofa overlap: the nearer one (lower on screen) is seat 4 / 6
    expect(seats[4]!.y).toBeGreaterThan(seats[5]!.y);
    expect(seats[6]!.y).toBeGreaterThan(seats[7]!.y);
  });

  it('blocks walking at the table and the five sofas, not on the floor between', () => {
    const d = DECOR_BY_ID.get('spy-set')!;
    const feet = decorSolids(d, 100, 300);
    expect(feet).toHaveLength(SPY_FEET.length);
    for (const [x, y, w, h] of feet) {
      expect(x).toBeGreaterThanOrEqual(100);
      expect(x + w).toBeLessThanOrEqual(194);
      expect(y).toBeGreaterThanOrEqual(300 - 82);
      expect(y + h).toBeLessThanOrEqual(300);
    }
  });
});
