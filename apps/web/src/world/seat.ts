// Where a sitter sits on a seat and how the seat and the person are layered. One function for every seat in the game
// (desk chairs and decor seats), following the approved poses mockup (poses-pilot):
//  - facing away (back to the camera): the person is BEHIND the backrest, drawn first and the whole chair over them, the
//    head overlapping the top of the backrest by about 4 px;
//  - facing the camera: the chair is drawn first and the person over the seat, hips just above the cushion. On every such
//    seat (showsLegs) the person's whole 32-row front frame is drawn, legs and shoes down to the seat's front edge, and no
//    part of the seat is drawn over them (a table in front of it still does, as before);
//  - facing sideways: the chair first, the person over it, hips on the seat (a pixel in from the chair's middle), the
//    approved "round 5" height: the sitting frame's hips (row 27) lie 3 rows under the seat top of a side chair.
// Map px; a piece's (x, y) is its bottom-left corner, `w`/`h` its picture.

/** Facing the camera, a sitter shows the whole front frame (legs and shoes) on every seat. Back and side views are unchanged. */
export const showsLegs = (face: SeatFace): boolean => face === 'down';

export type SeatFace = 'down' | 'up' | 'left' | 'right';
export interface SeatPose {
  /** Where the sitter stands (feet reference): the sprite is drawn from here. */
  x: number;
  y: number;
  dir: SeatFace;
  /** `behind`: the chair is drawn over the person; `over`: the person over the chair. */
  order: 'behind' | 'over';
}

/** Frame row of the sitting sprite at e.y - 29 + row: the bottom of the head is row 22, the hips row 27. */
const HEAD_BOTTOM = 22;
/** The head overlaps the backrest top by this much. */
const HEAD_OVER_BACK = 4;
/** Hips (row 27) lie just above the cushion top, which is this far below a chair picture's top. */
const CUSHION_ROW = 14;
/** Sideways: the sitting frame's row 0 lies this far under the top of the chair picture (hips on the seat). */
const SIDE_SEAT_ROW = 16;
/** Facing the camera on a seat this low (stools, poufs) the hips lie 3 rows under its top edge: y = top + 5 (hips are row 27 = y - 2). */
const LOW_SEAT_ROW = 5;
/** Seats lower than this (stools, poufs) have only a thin top, so the sitter is placed from the top edge. */
const LOW_SEAT = 17;

/** Sitting height on a side chair: the baseline row 29 of the sprite sits SIDE_SEAT_ROW under the chair's top. */
const sideY = (base: number, h: number) => (h <= LOW_SEAT ? base : Math.min(base, base - h + SIDE_SEAT_ROW));

/** The places on a piece that seats `n` people side by side (n = 1: just its seatPose). */
export function seatSlots(
  piece: { x: number; y: number },
  pic: { w: number; h: number },
  face: SeatFace,
  n: number,
): SeatPose[] {
  const one = seatPose(piece, pic, face);
  if (n < 2) return [one];
  return [-1, 1].map((s) => ({ ...one, x: one.x + (s * pic.w) / 4 }));
}

export function seatPose(piece: { x: number; y: number }, pic: { w: number; h: number }, face: SeatFace): SeatPose {
  const cx = piece.x + pic.w / 2;
  const base = piece.y;
  switch (face) {
    case 'up':
      // head bottom (row 22 at y - 7) lies HEAD_OVER_BACK under the top edge: y = top + 4 + 7
      return {
        x: cx,
        y: Math.min(base - 1, base - pic.h + HEAD_OVER_BACK + (29 - HEAD_BOTTOM)),
        dir: 'up',
        order: 'behind',
      };
    case 'down':
      return {
        x: cx,
        y: Math.min(base, base - pic.h + (pic.h <= LOW_SEAT ? LOW_SEAT_ROW : CUSHION_ROW + 1)),
        dir: 'down',
        order: 'over',
      };
    case 'left':
      return { x: cx - 1, y: sideY(base, pic.h), dir: 'left', order: 'over' };
    case 'right':
      return { x: cx + 1, y: sideY(base, pic.h), dir: 'right', order: 'over' };
  }
}

/** The depth key a sitter sorts by next to the seat's own key (its bottom edge): just before or just after it. */
export const seatDepth = (pieceY: number, order: SeatPose['order']) => pieceY + (order === 'behind' ? -0.5 : 0.5);
