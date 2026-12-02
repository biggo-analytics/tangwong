import { describe, expect, it } from 'vitest';
import { seatDepth, seatPose, showsLegs } from '../src/world/seat';

const chair = { x: 100, y: 200 };

describe('seat poses', () => {
  it('back to the camera: behind the backrest, the head 4 px over its top', () => {
    const p = seatPose(chair, { w: 16, h: 21 }, 'up');
    expect(p.order).toBe('behind');
    expect(p.x).toBe(108);
    // head bottom (frame row 22) is at y - 29 + 22; the backrest top is 21 above the base
    expect(p.y - 29 + 22).toBe(200 - 21 + 4);
    expect(seatDepth(200, p.order)).toBeLessThan(200);
  });
  it('facing the camera: the person over the seat, hips above the cushion, higher on a taller chair', () => {
    const tall = seatPose(chair, { w: 16, h: 24 }, 'down');
    const short = seatPose(chair, { w: 16, h: 19 }, 'down');
    expect(tall.order).toBe('over');
    expect(tall.y).toBeLessThan(short.y);
    expect(seatDepth(200, tall.order)).toBeGreaterThan(200);
    // a stool: the hips 3 rows under its top edge (y = top + 5), the shoes show under the person
    expect(seatPose(chair, { w: 13, h: 13 }, 'down').y).toBe(192);
  });
  it('sideways: over the chair, one pixel toward the way it faces, hips on the seat (round 5 height)', () => {
    const r = seatPose(chair, { w: 12, h: 23 }, 'right');
    const l = seatPose(chair, { w: 12, h: 23 }, 'left');
    expect([r.x, r.y, r.order]).toEqual([107, 193, 'over']);
    expect([l.x, l.y, l.order]).toEqual([105, 193, 'over']);
    // a low seat is sat on at its base
    expect(seatPose(chair, { w: 12, h: 15 }, 'right').y).toBe(200);
  });
  it('never puts the sitter below the chair base on a back view', () => {
    expect(seatPose(chair, { w: 16, h: 6 }, 'up').y).toBeLessThanOrEqual(199);
  });
  it('every seat facing the camera shows the whole front frame; back and side views do not', () => {
    expect(showsLegs('down')).toBe(true);
    for (const f of ['up', 'left', 'right'] as const) expect(showsLegs(f)).toBe(false);
  });
});
