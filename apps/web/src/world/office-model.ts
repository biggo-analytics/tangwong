// A cutaway of the same world the movement engine uses. x/y and dimensions are in map pixels, z is
// height above the floor. Solids are centred on x/y with their base at z. All models are procedural.
import { derive, houseRect, type Layout, TILE, type TileRect, tableSize } from '@tangwong/protocol';
import * as A from '../art/art.js';
import { setSeats } from '../art/board-set';
import { DECOR_BY_ID, decorAs, decorFacing, decorSize, decorUse } from '../art/decor';
import { gameSeats } from '../art/game-set';
import { spySeats } from '../art/spy-set';
import { type DoorState, OPEN_LAST } from './auto-door';
import type { PlacedDecor } from './engine';
import { floorStyle, wallStyle } from './layout';
import { seatPose } from './seat';

export interface OfficeDraw {
  piece?(id: number): void;
  box(x: number, y: number, z: number, w: number, d: number, h: number, color: string, angle?: number): void;
  cylinder(
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    color: string,
    topRadius?: number,
    sides?: number,
  ): void;
  shadow(x: number, y: number, z: number, rx: number, ry: number): void;
}

const cream = '#fff3d8';
const oak = '#e7ac72';
const walnut = '#955e43';
const ink = '#263847';
const mint = '#54b6a5';
const teal = '#327b7b';
const coral = '#ec895e';
const gold = '#f8c654';
const leaves = ['#227764', '#4ba574', '#88bc62'];
const wood = ['#e6b780', '#f1c792', '#edbe89', '#e8b984'];
const face = { down: 0, left: Math.PI / 2, up: Math.PI, right: -Math.PI / 2 };
const pixels = (r: TileRect): A.Rect => [r.x * TILE, r.y * TILE, r.w * TILE, r.h * TILE];

export function buildOffice(draw: OfficeDraw, layout: Layout, decor: readonly PlacedDecor[], night: boolean): void {
  const box = draw.box.bind(draw);
  const cylinder = draw.cylinder.bind(draw);
  const shadow = draw.shadow.bind(draw);
  const sky = night ? '#44628f' : '#9adee6';
  const light = night ? '#ffdb7c' : '#fef7e5';
  const geo = derive(layout);

  // Glazed transoms and recessed panels, with the upper walls cut away on the camera side.
  function wall(x: number, y: number, w: number, d: number, high = false, color = cream) {
    const cx = x + w / 2,
      cy = y + d / 2;
    const h = high ? 34 : 10;
    box(cx, cy, -1, w, d, h + 1, color);
    box(cx, cy, h, w, d, 1.3, high ? ink : walnut);
    box(cx, cy, h + 1.3, w - 0.7, d - 0.7, 1, high ? '#61908c' : oak);
    if (!high && d > 20 && w === TILE) {
      box(cx, cy, h + 2.3, 6, d - 3, 0.5, teal);
      box(cx, cy, h + 2.8, 4, d - 4, 0.3, sky);
    }
    if (!high) return;
    box(cx, y + d, 0, w, 1, 3, walnut);
    const n = Math.floor(w / 40);
    for (let i = 0; i < n; i++) {
      const px = x + ((i + 0.5) * w) / n;
      box(px, y + 0.2, 8, w / n - 4, 1.2, 21, ink);
      box(px, y - 0.3, 10, w / n - 7, 1, 17, sky);
      box(px, y - 0.8, 10, 1, 0.7, 17, cream);
      box(px, y - 0.8, 21, w / n - 7, 0.8, 1, cream);
      box(px, y - 0.9, 8, w / n - 3, 2, 1.4, oak);
      if (d >= TILE * 2) {
        // Skylights along the deep roof caps keep the exposed section distinct from the floor.
        box(px, cy, h + 2.3, w / n - 2, d - 6, 0.5, sky);
        box(px, cy - 5, h + 2.8, w / n - 2, 1, 0.3, '#cceced');
        box(px, cy, h + 2.8, 1, d - 6, 0.4, cream);
      }
    }
  }

  // Use long planks or large-format tiles so even the largest estate has bounded geometry.
  function floor(x: number, y: number, w: number, d: number, style = 0) {
    const plank = style === 0 || style === 1 || style === 4 || style === 7;
    const tint = style === 5 ? '#dfd5bf' : floorStyle(style).flat;
    const length = plank ? 84 : 40;
    const depth = plank ? 15 : 40;
    box(x + w / 2, y + d / 2, -0.8, w, d, 0.5, plank ? '#b27c59' : '#b5ad9c');
    for (let row = 0; row * depth < d; row++) {
      const v = row * depth,
        len = Math.min(depth, d - v);
      for (let u = plank && row % 2 ? -length / 2 : 0; u < w; u += length) {
        const a = Math.max(0, u),
          b = Math.min(w, u + length);
        const color = plank ? wood[(row * 3 + Math.ceil(u / length) + style) % wood.length]! : tint;
        box(x + (a + b) / 2, y + v + len / 2, -0.3, b - a - 0.42, len - 0.42, 0.3, color);
      }
    }
  }

  function plant(x: number, y: number, r: number, z = 0) {
    shadow(x, y, z + 0.18, r * 1.4, r);
    cylinder(x, y, z, r * 0.52, r * 1.15, cream, r * 0.79, 8);
    cylinder(x, y, z + r * 1.15, r * 0.69, 0.4, walnut, r * 0.69, 8);
    for (let i = 0; i < 5; i++) {
      const a = i * 2.4,
        h = (i === 4 ? 2.2 : 1.1 + i * 0.17) * r;
      const px = x + r * 0.47 * Math.sin(a),
        py = y + r * 0.47 * Math.cos(a);
      cylinder(px, py, z + r * 1.12, r * 0.35, h, leaves[i % 3]!, r * 0.58, 5);
      cylinder(px, py, z + r * 1.12 + h, r * 0.58, r * 0.6, leaves[(i + 1) % 3]!, 0, 5);
    }
  }

  function tree(x: number, y: number, size: number) {
    const r = size * 0.34;
    shadow(x, y, 0.16, r * 1.3, r);
    cylinder(x, y, -0.5, r * 0.2, r * 1.4, walnut, r * 0.14, 6);
    cylinder(x, y, r * 0.9, r * 0.54, r * 0.56, leaves[0]!, r, 7);
    cylinder(x, y, r * 1.46, r, r * 0.86, leaves[1]!, r * 0.73, 7);
    cylinder(x, y, r * 2.32, r * 0.73, r * 0.62, leaves[2]!, r * 0.24, 7);
  }

  function hedge(x: number, y: number, w: number, d: number, z: number) {
    const n = Math.ceil(w / 18);
    const radius = Math.min(w / n, d) * 0.56;
    const random = A.mulberry32(x * 109 + y);
    for (let i = 0; i < n; i++) {
      const cx = x + (w * (i + 0.5)) / n,
        cy = y + d * (0.42 + 0.16 * random());
      const height = 3 + random() * 4;
      const color = random() < 0.5 ? '#368665' : '#68a964';
      cylinder(cx, cy, z, radius * 0.8, height, color, radius, 7);
      cylinder(cx, cy, z + height, radius, 3, color, radius * 0.61, 7);
      if (i % 3 === 1) {
        cylinder(cx - 2, cy, z + height + 3, 2.8, 1, coral, 2, 6);
        cylinder(cx + 2, cy + 2, z + height + 3, 2.2, 1.5, gold, 1.6, 6);
      }
    }
  }

  for (const plot of [houseRect(layout), ...layout.land]) {
    const [x, y, w, d] = pixels(plot);
    box(x + w / 2, y + d / 2, -9, w, d, 8.4, night ? '#347060' : '#92bf83');
  }
  for (const c of layout.corridors) {
    const [x, y, w, d] = pixels(c);
    box(x + w / 2, y + d / 2, -0.55, w, d, 0.2, '#adc1b9');
    const count = Math.ceil(Math.max(w, d) / TILE / 2);
    const dx = w >= d ? w / count : w,
      dy = w < d ? d / count : d;
    for (let i = 0; i < count; i++) {
      box(
        x + dx * (0.5 + (w >= d ? i : 0)),
        y + dy * (0.5 + (w < d ? i : 0)),
        -0.35,
        dx - 0.45,
        dy - 0.45,
        0.2,
        '#d5d8ce',
      );
    }
  }
  for (const r of geo.rooms) floor(...pixels(r.inner), r.floor);
  // The walls of two adjacent rooms share a footprint. Merged runs already have doorways removed.
  const seen = new Set<string>();
  for (const rect of geo.solids) {
    const [x, y, w, d] = rect;
    const key = rect.join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    const back =
      d === TILE * 2 &&
      geo.rooms.find(({ footprint: r }) => r.y * TILE === y && x >= r.x * TILE && x < (r.x + r.w) * TILE);
    if (back) wall(x, y, w, d, true, wallStyle(back.wall).flat);
    else if (
      d === TILE * 2 &&
      geo.faces.some(({ rect: r }) => r.y * TILE === y && x >= r.x * TILE && x < (r.x + r.w) * TILE)
    ) {
      // The solid two-tile apron along the outside of a room becomes a recessed garden bed.
      box(x + w / 2, y + d / 2, -0.5, w, d, 5, cream);
      box(x + w / 2, y + d / 2, 4.5, w - 4, d - 5, 0.6, walnut);
      hedge(x + 2, y + 2, w - 4, d - 4, 5.1);
    } else wall(x, y, w, d);
  }
  for (const door of geo.doors) {
    const [x, y, w, d] = pixels(door);
    const side = door.side === 'w' || door.side === 'e';
    box(x + w / 2, y + d / 2, -0.4, w, d, 0.5, oak);
    const locked = layout.rooms.find((r) => r.id === door.room)?.locked;
    for (const edge of [-1, 1]) {
      const cx = x + w / 2 + (side ? 0 : edge * (w / 2 - 1)),
        cy = y + d / 2 + (side ? edge * (d / 2 - 1) : 0);
      box(cx, cy, 0, side ? 5 : 2, side ? 2 : 5, 20, ink);
      box(cx, cy, 20, side ? 5 : 2, side ? 2 : 5, 2, locked ? coral : mint);
    }
  }

  function chair(x: number, y: number, dir: A.Dir, cloth: string, width = 13, sofa = false) {
    const angle = face[dir],
      dx = Math.sin(angle),
      dy = -Math.cos(angle);
    shadow(x, y, 0.12, width * 0.67, 8);
    if (!sofa) {
      box(x, y, 1, 11, 2, 1.4, ink, 0.7);
      box(x, y, 1, 11, 2, 1.4, ink, -0.7);
      cylinder(x, y, 1, 1.4, 4, ink, 1.4, 6);
    }
    box(x, y, sofa ? 0.5 : 5, width, 12, sofa ? 4.5 : 1, sofa ? teal : ink, angle);
    box(x, y, sofa ? 5 : 6, width - 0.3, 11.7, sofa ? 2 : 1.5, cloth, angle);
    box(x + dx * 5, y + dy * 5, 6, width - 1, 2.5, 10, cloth, angle);
    if (!sofa) box(x + dx * 6, y + dy * 6, 6, 3, 2, 7, ink, angle);
    for (const e of [-1, 1])
      box(
        x + dy * e * width * 0.44,
        y - dx * e * width * 0.44,
        7,
        sofa ? 3 : 1.2,
        10,
        sofa ? 5 : 2,
        sofa ? cloth : ink,
        angle,
      );
  }

  function table(x: number, y: number, w: number, d: number, color = oak) {
    shadow(x, y, 0.16, w * 0.78, d * 0.72);
    for (const i of [-1, 1])
      for (const j of [-1, 1]) {
        box(x + i * (w / 2 - 2.4), y + j * (d / 2 - 2.4), 0, 2.4, 2.4, 11.5, ink);
      }
    box(x, y, 11, w - 0.8, d - 0.8, 0.8, walnut);
    box(x, y, 11.8, w, d, 1.2, color);
  }

  function workstation(x: number, y: number, w: number, z: number, v: number) {
    const rim = v % 2 ? ink : '#f1eee2';
    const screen = w > 24 ? 19 : Math.max(8, w - 2);
    box(x, y, z, 8, 4, 0.6, rim);
    box(x, y, z, 2, 2, 5, rim);
    box(x, y, z + 3, screen, 1.8, 11.5, rim);
    box(x, y + 1, z + 4, screen - 1.5, 0.5, 9.5, '#21426a');
    box(x, y + 1.3, z + 11.8, screen - 2, 0.3, 1, mint);
    for (let i = 0; i < 3; i++) {
      const len = (screen - 3) * (0.38 + 0.19 * ((v + i) % 3));
      box(x - screen / 2 + 1.8 + len / 2, y + 1.3, z + 6 + 1.7 * i, len, 0.35, 0.72, [gold, '#dfeaff', '#b5eaba'][i]!);
    }
    box(x, y + 7, z, screen * 0.74, 4, 0.8, ink);
    box(x, y + 7, z + 0.8, screen * 0.68, 2.6, 0.3, '#9faeb4');
    if (w > 25) {
      const side = v % 2 ? 1 : -1;
      box(x + side * 14, y, z, 5, 9, 10, rim);
      box(x + side * 14, y + 4.6, z + 7, 3, 0.5, 0.8, sky);
      box(x - side * 10, y + 7, z, 2.7, 3.6, 1, ink);
      cylinder(x - side * 13, y - 1, z, 2, 4, v % 2 ? coral : gold, 2.2, 8);
      cylinder(x - side * 13, y - 1, z + 4, 1.7, 0.15, walnut, 1.7, 8);
    }
  }

  function artwork(x: number, y: number, w: number, h: number, id: string, accent: string) {
    const window = id.includes('window');
    const landscape = /picture|photo|^art-|clock/.test(id);
    box(x, y, 18 - h / 2, w, 1.8, h, ink);
    box(x, y + 1, 19 - h / 2, w - 2, 0.7, h - 2, window || landscape ? sky : cream);
    if (window) {
      box(x, y + 1.4, 19 - h / 2, 1, 0.8, h - 2, cream);
      box(x, y + 1.4, 19, w - 1, 0.8, 1, cream);
      box(x, y + 1.2, 17 - h / 2, w + 2, 4, 1.5, oak);
    } else if (landscape) {
      box(x + w * 0.2, y + 1.6, 18 + h * 0.1, w * 0.14, 0.5, h * 0.18, gold);
      box(x, y + 1.6, 19 - h / 2, w - 2, 0.6, h * 0.29, teal);
      box(x - w * 0.18, y + 1.6, 18 - h * 0.27, w * 0.36, 0.5, h * 0.32, mint);
      box(x + w * 0.11, y + 1.6, 18 - h * 0.32, w * 0.11, 0.5, h * 0.27, cream);
    } else if (/blank|pie|note/.test(id)) {
      for (let i = 0; i < 3; i++) {
        box(x - w * 0.28, y + 1.6, 18 + h * (i - 1) * 0.23, w * 0.15, 0.4, h * 0.16, [gold, coral, mint][i]!);
        box(x + w * 0.07, y + 1.6, 18 + h * (i - 1) * 0.23, w * (0.4 + i * 0.07), 0.4, 1, teal);
      }
    } else {
      for (let i = 0; i < 4; i++)
        box(
          x + (i - 1.5) * w * 0.17,
          y + 1.5,
          18 - h * 0.32,
          w * 0.12,
          0.4,
          h * [0.22, 0.38, 0.31, 0.56][i]!,
          i % 2 ? accent : teal,
        );
    }
  }

  function cabinet(x: number, y: number, w: number, d: number, h: number, shelf = false) {
    shadow(x, y, 0.13, w * 0.7, d * 0.65);
    box(x, y, 0, w, d, h, shelf ? walnut : '#b9c9c8');
    box(x, y, h, w + 0.6, d + 0.5, 1, oak);
    const front = y + d / 2;
    if (shelf) {
      for (let r = 0; r < 3; r++) {
        const z = 1 + (r * h) / 3;
        box(x, front, z, w - 2, 1, h / 3 - 2, ink);
        const n = Math.max(1, Math.floor(w / 5));
        for (let i = 0; i < n; i++) {
          box(
            x + (i - (n - 1) / 2) * 4,
            front + 1,
            z,
            3.4,
            1.4,
            (h / 3 - 2) * (0.75 + ((i + r) % 3) * 0.1),
            [coral, gold, cream, mint][(i + r) % 4]!,
          );
        }
      }
    } else {
      for (let r = 0; r < 2; r++) {
        box(x, front, 0.5 + (r * h) / 2, w - 1.5, 1, h / 2 - 1, cream);
        box(x, front + 1, h * 0.36 + (r * h) / 2, w * 0.34, 1, 1.3, ink);
      }
    }
  }

  // The original house predates the builder. Its fixed objects (including the v1 meeting room) are
  // identified by their collision footprints, so the same drawing works on the short and fused maps.
  floor(A.FX0, A.FY0, A.FX1 - A.FX0, A.FY1 - A.FY0);
  if (A.MAP.gap) {
    const [l, r] = A.MAP.gap;
    box((l + r) / 2, A.FY0 / 2, -0.5, r - l, A.FY0, 0.5, '#d5d8ce');
    for (const edge of [l, r]) box(edge, A.FY0 / 2, 0, 1.2, A.FY0, 0.5, gold);
  }
  const meeting = A.ZONES.find((z) => z.id === 'meet');
  if (meeting) {
    floor(...meeting.r, 5);
    for (const [x, y, dir] of A.MEET_SEATS) chair(x, y, dir, teal);
  }
  for (const [x, y, w, d] of A.SOLIDS) {
    const cx = x + w / 2,
      cy = y + d / 2;
    if (w === 12 && d === 4) tree(cx, cy, 38 + (x % 12));
    else if (w === 14 && d === 6) {
      shadow(cx, cy, 0.14, 11, 8);
      box(cx, cy, 0, 12, 6, 32, walnut);
      box(cx, cy, 31, 14, 8, 2, oak);
      box(cx, cy, 2, 13, 7, 2, ink);
    } else if ((y === 0 && d >= 64) || (A.MAP.fused && y === 32)) {
      // Recess the main facade away from the spawn corridor, leaving a landscaped terrace.
      const front = y + d;
      wall(x, front - 10, w, 10, true);
      const depth = d - 10;
      box(cx, y + depth / 2, -0.65, w, depth, 4, '#adc2b3');
      box(cx, y + depth / 2, 3.35, w - 4, depth - 4, 1.5, walnut);
      box(cx, y + depth / 2, 4.85, w - 7, depth - 7, 1, '#69a56c');
      hedge(x + 4, y + 4, w - 8, Math.min(26, depth - 8), 5.85);
      if (depth > 44) {
        const count = Math.floor(w / 53);
        for (let i = 0; i < count; i++) plant(x + (w * (i + 0.5)) / count, front - 23, 6, 5.85);
      }
      if (d > 64) artwork(cx, front + 1, 54, 23, 'blank-board', coral);
    } else if (w === 64 && d === 20) {
      cabinet(cx, cy, w, 14, 9);
      box(cx, cy, 10, 48, 2, 26, ink);
      box(cx, cy + 1.25, 11, 46, 0.6, 24, '#225a72');
      for (let j = 0; j < 4; j++)
        box(cx - 12 + j * 8, cy + 1.7, 16, 6, 0.45, 3 + j * 3, [coral, cream, gold, mint][j]!);
    } else if (w === 36 && d === 128) {
      for (let i = 0; i < 12; i++) box(cx, y + ((i + 0.5) * d) / 12, -0.5, w, d / 12, 2.5 * (12 - i), oak);
    } else if (w === 56 && d === 14) {
      box(cx, cy, 5, w, 13, 2, teal);
      for (const i of [-1, 1]) box(cx + i * 23, cy, 7, 10, 13, 3, coral);
    } else if ((w === 27 && d === 23) || (w === 92 && d === 26)) {
      table(cx, cy, w, d);
    } else if (meeting && x >= meeting.r[0] && w > 6 && d > 4 && d <= 22) {
      if (w < 20) plant(cx, cy, 5);
      else cabinet(cx, cy, w, d, 17, true);
    } else wall(x, y, w, d, d === 9 && w === 68 && y < A.MAP.whisperDoor[1]);
  }
  const board = A.ZONES.find((z) => z.id === 'board');
  if (board) artwork(board.r[0] + board.r[2] / 2, A.FY0 + 1, 46, 21, 'notes', coral);

  // The sprites are anchored at their bottom left. Reuse the actual sitting positions, including
  // rotated chairs and game sets, so a seated avatar meets its cushion in either view.
  const surfaces = decor.flatMap((p) => {
    const d = DECOR_BY_ID.get(p.item);
    if (!d || !tableSize(p.item)) return [];
    const { w, h } = decorSize(d, p.turn, p.w, p.h);
    return [{ x: p.x, y: p.y, w, h }];
  });
  for (const p of decor) {
    const base = DECOR_BY_ID.get(p.item);
    if (!base) continue;
    draw.piece?.(p.id);
    const d = decorAs(base, p.at);
    const { w, h } = decorSize(d, p.turn, p.w, p.h);
    const x = p.x + w / 2,
      y = p.y;
    const id = d.id;
    const z =
      p.desk !== undefined || (d.top && surfaces.some((s) => x >= s.x && x <= s.x + s.w && y >= s.y - s.h && y <= s.y))
        ? 13
        : 0;
    const accent = /blue|grey|navy|dark/.test(id)
      ? teal
      : /orange|red|pink/.test(id)
        ? coral
        : /green/.test(id)
          ? mint
          : gold;
    if (d.grow) tree(x, y - 2, Math.min(55, h));
    else if (d.gameSet || d.boardSet) {
      const spy = d.boardSet === 'spy';
      const seats = d.gameSet ? gameSeats(d.gameSet, h, p) : spy ? spySeats(p) : setSeats(p);
      const mat = d.gameSet?.game === 'pokdeng';
      const cot = d.gameSet?.game === 'dummy';
      const cy = y - h / 2;
      if (mat) box(x, cy, 0, w, h, 0.45, '#a4c5ad');
      const size = mat ? 27 : cot ? w - 2 : 44;
      table(x, cy, size, mat ? 22 : cot ? 40 : 30);
      for (const seat of seats) chair(seat.x, seat.y, seat.dir, spy || mat ? teal : coral, 13, spy || mat || cot);
      if (d.boardSet && !spy) {
        box(x, cy, 13, 23, 23, 0.5, cream);
        const n = d.boardSet === 'xo' ? 3 : 6;
        for (let i = 0; i < n; i++)
          for (let j = 0; j < n; j++)
            if ((i + j) % 2) {
              box(x + 22 * ((i + 0.5) / n - 0.5), cy + 22 * ((j + 0.5) / n - 0.5), 13.5, 22 / n, 22 / n, 0.2, teal);
            }
      } else box(x, cy, 13, size * 0.67, 15, 0.4, teal);
    } else if (decorUse(d) === 'sit') {
      const s = seatPose(p, { w, h }, decorFacing(d, p.turn ?? 0, !!p.flip));
      if (id.includes('stool')) {
        cylinder(x, s.y, 0.1, 4, 6, walnut, 3, 8);
        cylinder(x, s.y, 6, 5.5, 1.5, accent, 5.5, 10);
      } else {
        chair(s.x, s.y, s.dir, accent, Math.max(10, w - 2), w > 22 || id === 'legacy-zaisu');
        if (w > 26 && s.dir === 'down') box(s.x + w * 0.28, s.y - 2, 7, 6, 4, 6, coral, -0.24);
      }
    } else if (d.kind === 'wall') {
      // Hung pieces have a 2D anchor within the wall rather than on its inner edge.
      const back = geo.rooms.find(
        ({ footprint: r }) => y >= r.y * TILE && y <= (r.y + 2) * TILE && x >= r.x * TILE && x <= (r.x + r.w) * TILE,
      );
      const front = back ? back.inner.y * TILE : y <= A.FY0 && y >= A.FY0 - 32 ? A.FY0 : y;
      artwork(x, front + 1, Math.max(w, 7), Math.min(Math.max(6, h), 24), id, accent);
    } else if (d.kind === 'floor') {
      box(x, y - h / 2, 0, w, h, 0.33, accent);
      if (w > 12 && h > 12) box(x, y - h / 2, 0.33, w - 4, h - 4, 0.12, id.includes('gold') ? '#e4b47f' : '#a0c7bd');
    } else if (d.cat === 'plant') {
      const r = Math.min(z ? 3 : 7, w * 0.36);
      plant(x, y - r, r, z);
    } else if (id.startsWith('pc-') || id.startsWith('monitor') || id === 'laptop-open') {
      workstation(x, y - 4, w, z, p.id);
    } else if (d.cat === 'light') {
      const stem = Math.min(h * 0.62, z ? 7 : 19);
      cylinder(x, y - 4, z, 4, 0.7, ink, 4, 8);
      cylinder(x, y - 4, z, 0.6, stem, ink, 0.6, 6);
      cylinder(x, y - 4, z + stem, 6, 6, p.on ? light : gold, 3, 8);
    } else if (id.includes('dish-') || id.includes('plate')) {
      cylinder(x, y - 4, z, 5, 1, cream, 6, 8);
      cylinder(x, y - 4, z + 1, 4, 1.5, accent, 3, 6);
    } else if (z) {
      box(x, y - 3, z, w * 0.72, 6, Math.min(7, h * 0.47), accent);
      box(x, y - 3, z + Math.min(7, h * 0.47), w * 0.61, 5, 0.9, cream);
    } else if (id.includes('printer-desk')) {
      cabinet(x, y - 8, w, 16, 12);
      box(x, y - 9, 13, w - 7, 12, 8, ink);
      box(x, y - 9, 21, w - 6, 13, 1.7, cream);
      box(x, y - 3, 15, w - 10, 6, 0.7, cream);
    } else if (id.includes('vending')) {
      const front = y - 1;
      box(x, y - 8, 0, w, 14, 30, coral);
      box(x, front, 10, w - 4, 1.2, 17, ink);
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 3; j++) {
          box(x + (i - 1) * w * 0.23, front + 1, 11 + j * 5, 3, 1.3, 4, [sky, cream, gold][(i + j) % 3]!);
        }
      box(x, front, 3, w - 7, 1, 4, ink);
    } else if (id === 'water-cooler') {
      cabinet(x, y - 6, w, 11, 17);
      cylinder(x, y - 6, 18, 4, 10, sky, 5, 8);
    } else if (id === 'legacy-jar' || id === 'legacy-stove') {
      cylinder(x, y - 8, 0, 7, 13, walnut, 11, 8);
      cylinder(x, y - 8, 13, 11, 6, coral, 7, 8);
      cylinder(x, y - 8, 19, 6, 0.5, ink, 6, 8);
    } else if (id.includes('shelf')) {
      cabinet(x, y - 6, w, 12, Math.min(h, 29), true);
    } else if (id.startsWith('counter-')) {
      cabinet(x, y - 7, w, 14, 12);
    } else if (tableSize(id) || id.includes('low-table')) {
      const depth = d.stretch || id === 'meeting-table' || id.startsWith('dining-') ? h : Math.min(h, 24);
      table(x, y - depth / 2, w, depth, id.includes('white') ? cream : oak);
      if (id === 'meeting-table') {
        box(x, y - depth / 2, 13, w * 0.87, 5, 0.5, teal);
        for (const side of [-1, 1]) box(x + side * w * 0.26, y - depth * 0.28, 13, 9, 7, 0.3, light, 0.09);
      }
    } else if (decorUse(d) === 'sleep') {
      box(x, y - h / 2, 0, w, h, 5, walnut);
      box(x, y - h / 2, 5, w, h, 3.5, mint);
      box(x - w * 0.36, y - h / 2, 8.5, w * 0.22, h * 0.72, 2, cream);
    } else {
      // A consistent freestanding silhouette for less common objects from the large 2D catalog.
      cabinet(x, y - Math.min(h * 0.28, 8), w, Math.min(h * 0.56, 16), Math.max(4, Math.min(32, h * 0.73)));
    }
  }
}

/** The sliding panels follow the simulation's actual opening and lock state. */
export function drawOfficeDoors(draw: OfficeDraw, doors: readonly DoorState[]) {
  for (const d of doors) {
    const side = d.side === 'w' || d.side === 'e';
    const cx = (d.x + d.w / 2) * TILE;
    const cy = (d.y + d.h / 2) * TILE;
    const gap = (d.f / OPEN_LAST) * (side ? 12 : 9);
    const width = 15 - gap;
    for (const sign of [-1, 1]) {
      const move = (gap + width / 2) * sign;
      const x = cx + (side ? 0 : move);
      const y = cy + (side ? move : 0);
      draw.box(x, y, 0.1, side ? 2 : width, side ? width : 2, 16, '#477477');
      draw.box(x, y, 3, side ? 2.2 : width - 1, side ? width - 1 : 2.2, 12, '#92c8cd');
      draw.box(x, y, 16, side ? 2.7 : width, side ? width : 2.7, 1.2, ink);
    }
  }
}
