import { describe, expect, it } from 'vitest';
import { OfficeCamera, pickOffice } from '../src/world/office-camera';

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
