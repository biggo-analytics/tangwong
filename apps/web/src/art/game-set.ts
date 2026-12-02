// The first house's game spots as pieces of furniture: the XO easel with its two chairs, the pok deng mat with its four
// cushions and card table, the dummy cot. Each is one piece (one picture, as it was drawn into the map) bound to a table
// of its game; its seats are where people sit down and join that table's seat of the same number. What a set is made of
// lives in the catalog item (`gameSet`, art/decor.ts); this file turns it into places on the map.
import { type SeatFace, type SeatPose, seatPose } from '../world/seat';

/** One place to sit at a game piece. */
export interface GameSeatDef {
  /** The table's seat number (0 …) this place is: someone sitting here takes that seat. */
  seat: number;
  face: SeatFace;
  /** A seat with a picture of its own (a chair, a cushion): its box in the piece's picture [x, y, w, h], from the top-left. */
  box?: [number, number, number, number];
  /** A place without one (a spot at the cot): where the sitter's feet are, [dx from the left, up from the bottom edge]. */
  at?: [number, number];
}

/** What makes a catalog item a game spot. */
export interface GameSetDef {
  /** The game's id (`xo`, `pokdeng`, `dummy`): the table behind the piece is one of its tables. */
  game: string;
  /** What the card over it calls it. */
  name: string;
  seats: GameSeatDef[];
  /**
   * Where a click opens the card, as boxes [x, y, w, h] in the picture (left out: anywhere on it). A mat people walk across
   * must not take every click, so its cushions and table are the only places.
   */
  hit?: [number, number, number, number][];
  /** Where walking up and stopping opens the card, [x0, y0, x1, y1] from the piece's bottom-left (y up is negative); left out: along its front. */
  near?: [number, number, number, number];
}

/** A seat on the map: where the sitter stands, how they face, and its picture's box [x, y (top), w, h]. */
export interface PieceSeat extends SeatPose {
  seat: number;
  box: [number, number, number, number];
}

/** The seats of a game piece placed with its bottom-left corner at (x, y), the picture `h` tall. Everyone sits over the piece. */
export function gameSeats(def: GameSetDef, h: number, p: { x: number; y: number }): PieceSeat[] {
  const top = p.y - h;
  return def.seats.map((s) => {
    if (s.box) {
      const [bx, by, bw, bh] = s.box;
      const pose = seatPose({ x: p.x + bx, y: top + by + bh }, { w: bw, h: bh }, s.face);
      return { ...pose, order: 'over', seat: s.seat, box: [p.x + bx, top + by, bw, bh] };
    }
    const [dx, up] = s.at ?? [0, 0];
    return {
      x: p.x + dx,
      y: p.y - up,
      dir: s.face,
      order: 'over',
      seat: s.seat,
      box: [p.x + dx - 8, p.y - up - 16, 16, 16],
    };
  });
}

/** Is the map point (wx, wy) a place that opens the card of this piece (see `hit`)? */
export function gameHit(def: GameSetDef, h: number, p: { x: number; y: number }, wx: number, wy: number): boolean {
  if (!def.hit) return true;
  const top = p.y - h;
  return def.hit.some(([x, y, w, hh]) => wx >= p.x + x && wx < p.x + x + w && wy >= top + y && wy < top + y + hh);
}

/** Has someone who stopped at (x, y) walked up to this piece's front (see `near`)? */
export function gameNear(def: GameSetDef, w: number, p: { x: number; y: number }, x: number, y: number): boolean {
  const [x0, y0, x1, y1] = def.near ?? [-8, -4, w + 8, 12];
  return x > p.x + x0 && x < p.x + x1 && y > p.y + y0 && y < p.y + y1;
}
