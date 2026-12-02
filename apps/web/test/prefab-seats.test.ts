import { PLANS, PREFABS, planRoom, prefabPieces } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import { DECOR_BY_ID, decorFacing, decorPic, decorUse } from '../src/art/decor';
import { pickPiece } from '../src/world/pick';
import { seatPose } from '../src/world/seat';

// Every seat of every ready-made room and of the whole office plan can be sat on by a double click on its picture:
// the click must land on the seat itself (not on the rug under it or anything else), and a sitter has a place to be.
interface Piece {
  item: string;
  x: number;
  y: number;
  turn: number;
  flip: boolean;
}
const sizeOf = (p: Piece) => {
  const d = DECOR_BY_ID.get(p.item);
  return d ? decorPic(d, p.turn) : null;
};
const isFloor = (p: Piece) => DECOR_BY_ID.get(p.item)?.kind === 'floor';
const isSeat = (p: Piece) => {
  const d = DECOR_BY_ID.get(p.item);
  return !!d && decorUse(d) === 'sit';
};

const SETS: [string, Piece[]][] = [
  ...PREFABS.map((p): [string, Piece[]] => [p.id, prefabPieces(p, 10, 10)]),
  ...PLANS.map((pl): [string, Piece[]] => [pl.id, pl.rooms.flatMap((r) => planRoom(r)?.pieces ?? [])]),
];

describe('every seat in every prefab room and plan', () => {
  for (const [name, pieces] of SETS) {
    const seats = pieces.filter(isSeat);
    it(`${name}: ${seats.length} seats, each is picked by a click on its middle`, () => {
      const failures: string[] = [];
      for (const s of seats) {
        const pic = sizeOf(s)!;
        // the middle of the picture and a point on its lower half (where the cushion is)
        for (const [fx, fy] of [
          [0.5, 0.5],
          [0.5, 0.75],
        ] as const) {
          const hit = pickPiece(pieces, sizeOf, isFloor, s.x + pic.w * fx, s.y - pic.h * (1 - fy));
          if (hit !== s) failures.push(`${s.item}@${s.x},${s.y} click ${fx},${fy} hit ${hit?.item ?? 'nothing'}`);
        }
        const d = DECOR_BY_ID.get(s.item)!;
        const face = decorFacing(d, s.turn, s.flip);
        expect(seatPose(s, pic, face).y).toBeLessThanOrEqual(s.y);
      }
      expect(failures).toEqual([]);
    });
  }
  it('there are seats to check', () => {
    expect(SETS.flatMap(([, p]) => p.filter(isSeat)).length).toBeGreaterThan(20);
  });
  it('a rug under a sofa does not take its clicks (private-rest)', () => {
    const rest = PREFABS.find((p) => p.id === 'private-rest')!;
    const pieces = prefabPieces(rest, 0, 0);
    expect(pieces.some(isFloor)).toBe(true);
    const sofa = pieces.find((p) => p.item === 'sofa-grey')!;
    expect(pickPiece(pieces, sizeOf, isFloor, sofa.x + 15, sofa.y - 8)).toBe(sofa);
  });
});
