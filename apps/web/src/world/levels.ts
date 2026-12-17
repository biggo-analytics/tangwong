import type { LifeView } from '@tangwong/protocol';
import type { Zone } from '../art/art.js';

export const FLOOR_NAMES = { upstairs: 'ชั้น 2 · ห้องนั่งเล่น', rooftop: 'ดาดฟ้า', backyard: 'สวนหลังบ้าน' } as const;
export type Level = keyof typeof FLOOR_NAMES;
export const isLevel = (zone: string): zone is Level => Object.hasOwn(FLOOR_NAMES, zone);
export function levelZone(id: Level): Zone {
  return { id, name: FLOOR_NAMES[id], r: [0, 0, 384, 256], act: null };
}
export const levelBounds = { x0: 0, y0: 0, x1: 384, y1: 256 };
export const levelAction = (id: Level, x: number, y: number) => {
  if (x >= 24 && x <= 64 && y >= 22 && y < 76) return 'levels';
  if (x >= 72 && x <= 113 && y >= 22 && y < 76) return id === 'rooftop' ? 'upstairs' : 'ground';
  if (id === 'upstairs' && x >= 120 && x <= 159 && y >= 22 && y < 76) return 'rooftop';
  if (id === 'backyard' && x >= 188 && x < 338 && y >= 88 && y <= 198) return 'garden';
  return null;
};
export function canWalk(id: Level, x: number, y: number) {
  if (x < 22 || x > 362 || y < 76 || y > 233) return false;
  if (id === 'backyard') return levelAction(id, x, y) !== 'garden';
  return !(x >= 186 && x <= 325 && y > 110 && y < 136);
}

/** Small pixel scenes drawn in map coordinates. Ground-floor furniture, labels and doors never bleed upstairs. */
export function drawLevel(g: CanvasRenderingContext2D, id: Level, life: LifeView, night: boolean) {
  const yard = id === 'backyard',
    sky = id === 'rooftop';
  const r = (x: number, y: number, w: number, h: number, c: string) => {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  };
  const timber = '#754543',
    dark = '#33354c',
    sun = '#ffcf75',
    ivory = '#fff0cf';
  r(-3000, -3000, 6400, 6400, night ? '#262b49' : sky ? '#97cdea' : yard ? '#5a954f' : '#464460');
  if (sky) {
    for (let x = -400; x < 800; x += 36) {
      const y = 10 + Math.round(15 * Math.sin(x));
      r(x, y, 34, 100, night ? '#413965' : '#6c96ba');
      for (let i = 0; i < 3; i++) r(x + 6 + i * 9, y + 5, 4, 6, night ? sun : '#a3d4ef');
    }
  }
  r(7, 43, 370, 207, dark);
  r(10, 40, 364, 204, timber);
  const floor = yard ? ['#8abc59', '#91c263'] : sky ? ['#af9f9e', '#c5b3aa'] : ['#dea875', '#e7b682'];
  for (let y = 0; y < 12; y++)
    for (let x = 0; x < 23; x++) {
      r(8 + x * 16, 48 + y * 16, 16, 16, floor[(x + y) % 2]!);
      if (yard) r(12 + x * 16, 56 + y * 16, 2, 3, '#73a554');
      else r(8 + x * 16, 63 + y * 16, 16, 1, sky ? '#988992' : '#d09964');
    }
  r(8, 39, 368, 9, timber);
  if (!sky && !yard) {
    r(8, 8, 368, 50, '#ce8463');
    r(8, 12, 368, 38, '#ffe2b1');
    for (let x = 180; x < 360; x += 60) {
      r(x, 16, 48, 30, timber);
      r(x + 3, 18, 42, 24, night ? dark : '#85cae2');
      r(x + 23, 18, 2, 25, ivory);
      r(x, 29, 47, 2, ivory);
      r(x - 2, 42, 52, 5, '#bc7653');
    }
  } else for (let x = 12; x < 375; x += 18) r(x, 32, 5, 26, '#905746');
  g.save();
  g.font = 'bold 10px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const label = (x: number, y: number, w: number, t: string) => {
    r(x - w / 2, y - 8, w, 16, dark);
    g.fillStyle = ivory;
    g.fillText(t, x, y);
  };
  r(24, 23, 40, 46, dark);
  r(27, 25, 34, 42, '#789098');
  r(31, 34, 26, 32, '#adc4c6');
  r(43, 35, 2, 31, dark);
  label(44, 25, 40, 'ลิฟต์');
  const stair = (x: number, up: boolean) => {
    for (let i = 0; i < 7; i++) {
      r(x + i * 2, 42 + i * 4, 24, 5, timber);
      r(x + i * 2, 42 + i * 4, 24, 2, '#efc68d');
    }
    label(x + 18, 25, 40, up ? 'ขึ้น' : 'ลง');
  };
  stair(74, false);
  if (id === 'upstairs') stair(122, true);
  if (yard) {
    life.plots.forEach((p, i) => {
      const x = 192 + (i % 3) * 48,
        y = 90 + Math.floor(i / 3) * 54;
      r(x, y, 44, 48, timber);
      r(x + 2, y + 2, 40, 42, '#b77650');
      for (let k = 0; k < 3; k++) {
        r(x + 3, y + 8 + 13 * k, 38, 6, '#92503c');
        if (p)
          for (let j = 0; j < 3; j++) {
            const u = x + 8 + 12 * j,
              v = y + 8 + 13 * k;
            r(u, v - 5, 3, 9, '#386d36');
            r(u - 3, v - 4, 8, 4, '#75ba49');
            if (p.drops)
              r(u - 1, v, 5, 3 + p.drops, p.crop === 'corn' ? sun : p.crop === 'carrot' ? '#ff9045' : '#e44e48');
          }
      }
    });
    label(262, 77, 72, 'ดูแลสวน');
  } else {
    r(157, 98, 194, 99, sky ? '#317580' : '#ad5249');
    r(161, 102, 186, 91, sky ? '#77b6ac' : '#e8987b');
    r(166, 107, 176, 81, sky ? '#428e8b' : '#c86956');
    for (let x = 192; x < 325; x += 43) {
      r(x, 97, 42, 37, timber);
      r(x + 1, 96, 40, 31, '#2a6469');
      r(x + 3, 98, 36, 17, '#58a798');
      r(x + 3, 116, 36, 9, '#84bf9c');
      r(x + 6, 103, 12, 10, sun);
    }
    r(219, 148, 77, 20, timber);
    r(217, 145, 81, 17, '#fac684');
    r(245, 144, 10, 9, ivory);
  }
  for (const x of [18, 350])
    for (let y = 90; y < 228; y += 45) {
      r(x, y + 9, 14, 11, '#c77a55');
      r(x - 3, y - 6, 20, 16, '#346a48');
      r(x, y - 10, 15, 15, '#579248');
      r(x + 3, y - 7, 6, 5, sun);
    }
  g.restore();
}
