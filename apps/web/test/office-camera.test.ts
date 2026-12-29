import { describe, expect, it } from 'vitest';
import { OfficeCamera, type PickBox, pickOffice } from '../src/world/office-camera';

describe('Office camera', () => {
  it('picks the desk rather than the floor behind it, from every direction', () => {
    const camera = new OfficeCamera();
    for (const yaw of [0, Math.PI / 2, Math.PI, -1.9]) {
      Object.assign(camera, { yaw, pitch: 0.42 });
      const frame = camera.frame(36, 50, 1280, 720);
      const mouse = frame.project(36, 50, 18)!;
      const floor = frame.floor(mouse.x, mouse.y)!;
      expect(
        pickOffice(frame, floor, [
          { id: 1, min: [22, 40, 0], max: [50, 60, 12] },
          { id: 2, min: [30, 44, 12], max: [42, 56, 22] },
          { id: 3, min: [floor.x - 3, floor.y - 3, 0], max: [floor.x + 3, floor.y + 3, 12] },
        ]),
      ).toBe(2);
      expect(pickOffice(frame, floor, [{ id: 4, min: [900, 900, 0], max: [999, 999, 100] }])).toBeNull();
    }
  });
  it('picks a board where its wall holds it, and not at all once that wall is down', () => {
    const frame = new OfficeCamera().frame(36, 50, 1280, 720);
    const boxes: PickBox[] = [{ id: 1, min: [20, 49, 14], max: [52, 51, 30], wall: 7 }];
    const click = (z: number, down?: number) => {
      const at = frame.project(36, 50, z)!;
      const sinks = down === undefined ? undefined : Object.assign(new Float32Array(13), { 7: down });
      return pickOffice(frame, frame.floor(at.x, at.y)!, boxes, sinks);
    };
    expect([click(22), click(22, 0)]).toEqual([1, 1]);
    // halfway down it is found where it shows now
    expect([click(26, 12), click(8, 12)]).toEqual([null, 1]);
    expect([click(22, 40), click(4, 40)]).toEqual([null, null]);
  });
  it('picks the same map point as the GPU after a turn, pan, tilt or zoom', () => {
    for (const yaw of [0, Math.PI / 2, Math.PI, -1.245]) {
      for (const pitch of [0.4, 0.9, 1.4]) {
        const cam = new OfficeCamera();
        Object.assign(cam, { yaw, pitch, panX: 34, panY: -56, distance: 189 });
        const frame = cam.frame(271, -24, 1100, 860);
        const m = frame.matrix;
        const clip = (i: number) => m[i]! * 316 + m[i + 4]! * -102 + m[i + 12]!;
        const p = frame.project(316, -102, 0)!;
        expect(p.x).toBeCloseTo(550 * (1 + clip(0) / clip(3)), 3);
        expect(p.y).toBeCloseTo(430 * (1 - clip(1) / clip(3)), 3);
        const q = frame.floor(p.x, p.y)!;
        expect(q.x).toBeCloseTo(316);
        expect(q.y).toBeCloseTo(-102);
      }
    }
  });
  it('keeps the avatar visible at the limits and rejects picks above the horizon', () => {
    const cam = new OfficeCamera();
    cam.scale(0.001);
    cam.rotate(-200, -999);
    const frame = cam.frame(0, 0, 600, 800);
    expect(frame.floor(300, -200)).toBeNull();
    expect(frame.project(0, 0, 26)?.y).toBeGreaterThan(0);
    expect(frame.project(0, 0, 0)?.y).toBeLessThan(800);
    cam.scale(1e6);
    cam.rotate(200, 999);
    expect(cam.distance).toBeLessThan(2000);
    expect(cam.pitch).toBeLessThan(Math.PI / 2);
    expect(cam.frame(0, 0, 100, 100).project(0, 0, 3000)).toBeNull();
  });
});

it('culls distant silhouettes without dropping a visible foot, head, ring or shoulder at the viewport edges', () => {
  const cam = new OfficeCamera();
  for (const yaw of [0, 0.75, -2])
    for (const pitch of [0.4, 1.4])
      for (const distance of [105, 490, 1250]) {
        Object.assign(cam, { yaw, pitch, distance });
        const frame = cam.frame(0, 0, 390, 840);
        expect(frame.avatarVisible(0, 0)).toBe(true);
        expect(frame.avatarVisible(5000 * Math.cos(yaw), -5000 * Math.sin(yaw))).toBe(false);
        for (let x = -500; x < 500; x += 27)
          for (let y = -500; y < 500; y += 31) {
            if (frame.avatarVisible(x, y)) continue;
            for (const [dx, dy, z] of [
              [0, 0, 31],
              [0, 0, 0],
              [11, 0, 0],
              [-11, 0, 0],
              [0, 11, 0],
              [0, -11, 0],
            ] as const) {
              const p = frame.project(x + dx, y + dy, z);
              if (p && p.x >= 0 && p.y >= 0 && p.x <= 390 && p.y <= 840) throw Error('visible silhouette culled');
            }
          }
      }
});

describe('turning with the buttons', () => {
  it('jumps when motion is reduced, and glides otherwise', () => {
    const cam = new OfficeCamera();
    const from = cam.yaw;
    cam.turn(0.5);
    expect(cam.yaw).toBeCloseTo(from + 0.5);
    cam.turn(0.5, 1000, true);
    expect(cam.yaw).toBeCloseTo(from + 0.5);
    cam.step(1130);
    const half = cam.yaw;
    expect(half).toBeGreaterThan(from + 0.7);
    expect(half).toBeLessThan(from + 1);
    cam.step(1400);
    expect(cam.yaw).toBeCloseTo(from + 1);
    // it has arrived, so nothing moves on its own any more
    cam.step(5000);
    expect(cam.yaw).toBeCloseTo(from + 1);
  });
  it('adds a second press to a turn that is still going, and lets go when someone drags', () => {
    const cam = new OfficeCamera();
    const from = cam.yaw;
    cam.turn(0.5, 1000, true);
    cam.step(1100);
    cam.turn(0.5, 1100, true);
    cam.step(1400);
    expect(cam.yaw).toBeCloseTo(from + 1);
    cam.turn(0.5, 2000, true);
    cam.step(2050);
    cam.rotate(10, 0);
    const held = cam.yaw;
    cam.step(2300);
    expect(cam.yaw).toBe(held);
  });
});

it('shows more to the sides in a narrow window, so a phone sees the room and not one desk', () => {
  const wide = (w: number, h: number) => {
    const frame = new OfficeCamera().frame(0, 0, w, h);
    const [a, b] = [frame.floor(0, h / 2)!, frame.floor(w, h / 2)!];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  expect(wide(390, 844)).toBeGreaterThan(220);
  // a normal window is as before: its height alone sets the scale
  const frame = new OfficeCamera().frame(0, 0, 1280, 720);
  expect(1 / frame.pixel).toBeCloseTo((2.75 * 720) / 2);
});
