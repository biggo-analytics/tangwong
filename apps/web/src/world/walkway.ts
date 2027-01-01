// Does a dropped piece of furniture close a walkway? The floor is flood-filled from the entrance with a walker box a
// little wider than a person, before and after the drop: every door and every seat that could be reached before must
// still have a standing spot next to it. Pure functions on map px, run only on a drop (no DOM, no game state).

import { TILE } from '@tangwong/protocol';
import type { Rect } from './auto-door';

/** The walker: 14 x 6 (a person is 10 x 4), so nobody has to squeeze through. */
export const WALKER = { w: 14, h: 6 } as const;
/** The grid's step. */
export const STEP = 2;
/** How close (px) a standing spot must be to count as next to a seat or a door. */
const REACH = 3;
/** From either side of a door one must be able to get this far away from it: less is a sealed doorway. */
const DOOR_DEPTH = 20;

export interface WalkDoor {
  id: string;
  /** The doorway itself. */
  rect: Rect;
  /** Walked through up and down (a north or south door), or left and right (a side door). */
  axis: 'ns' | 'we';
}

export interface WalkMap {
  bounds: { x0: number; y0: number; x1: number; y1: number };
  isLand(tx: number, ty: number): boolean;
  /** Everything that never moves: walls, water, the jambs of the (open) doors. */
  walls: readonly Rect[];
  doors: readonly WalkDoor[];
  /** Where people arrive (their feet). */
  start: { x: number; y: number };
}

export interface WalkPiece {
  /** What blocks walking. */
  solids: readonly Rect[];
  /** The places to sit: one box each. `n` people share one (a sofa). */
  seats: readonly { id: string; rect: Rect; n?: number }[];
}

export interface Lost {
  kind: 'door' | 'seat';
  id: string;
  /** People who can no longer get there (1 for a door). */
  n: number;
  /** Where to put the mark. */
  x: number;
  y: number;
}

export interface WalkResult {
  lost: Lost[];
  /** Floor that was walkable to before and is not any more. */
  floor: Rect[];
  /** The way that is gone: from the entrance to the first thing lost, over the floor as it was. */
  path: [number, number][];
}

interface Goal {
  kind: 'door' | 'seat';
  /** The door or seat. */
  id: string;
  /** A walker box overlapping this stands next to it. */
  area: Rect;
  n: number;
  mark: [number, number];
  door?: Rect;
}

interface Grid {
  x0: number;
  y0: number;
  nx: number;
  ny: number;
  /** 1 where the walker box cannot be. */
  blocked: Uint8Array;
}

/** The columns and rows whose walker box overlaps `r`. */
function cells(g: Grid, [x, y, w, h]: Rect) {
  return [
    Math.max(0, Math.floor((x - WALKER.w - g.x0) / STEP) + 1),
    Math.min(g.nx - 1, Math.ceil((x + w - g.x0) / STEP) - 1),
    Math.max(0, Math.floor((y - WALKER.h - g.y0) / STEP) + 1),
    Math.min(g.ny - 1, Math.ceil((y + h - g.y0) / STEP) - 1),
  ] as const;
}

function stamp(g: Grid, rects: readonly Rect[]) {
  for (const r of rects) {
    const [a, b, c, d] = cells(g, r);
    if (a > b) continue;
    for (let j = c; j <= d; j++) g.blocked.fill(1, j * g.nx + a, j * g.nx + b + 1);
  }
}

/** The floor with only the walls (and the edge of the land) on it. */
function bare(map: WalkMap): Grid {
  const { x0, y0, x1, y1 } = map.bounds;
  const nx = Math.max(0, Math.floor((x1 - x0 - WALKER.w) / STEP) + 1);
  const ny = Math.max(0, Math.floor((y1 - y0 - WALKER.h) / STEP) + 1);
  const g: Grid = { x0, y0, nx, ny, blocked: new Uint8Array(nx * ny) };
  const sea: Rect[] = [];
  // (a 2 px margin must be land too, as for a person: boxOnLand)
  for (let ty = Math.floor(y0 / TILE) - 1; ty <= Math.ceil(y1 / TILE); ty++)
    for (let tx = Math.floor(x0 / TILE) - 1; tx <= Math.ceil(x1 / TILE); tx++)
      if (!map.isLand(tx, ty)) sea.push([tx * TILE - 2, ty * TILE - 2, TILE + 4, TILE + 4]);
  stamp(g, sea);
  stamp(g, map.walls);
  return g;
}

const withPieces = (base: Grid, pieces: readonly WalkPiece[]): Grid => {
  const g = { ...base, blocked: base.blocked.slice() };
  for (const p of pieces) stamp(g, p.solids);
  return g;
};

/** The free cell at or nearest to where people arrive (a piece may stand right on it). */
function startCell(g: Grid, { x, y }: { x: number; y: number }): number {
  const ci = Math.round((x - WALKER.w / 2 - g.x0) / STEP);
  const cj = Math.round((y - WALKER.h + 1 - g.y0) / STEP);
  for (let r = 0; r < Math.max(g.nx, g.ny); r++)
    for (let j = cj - r; j <= cj + r; j++)
      for (let i = ci - r; i <= ci + r; i += j === cj - r || j === cj + r ? 1 : 2 * r || 1)
        if (i >= 0 && j >= 0 && i < g.nx && j < g.ny && !g.blocked[j * g.nx + i]) return j * g.nx + i;
  return -1;
}

/** Every cell reachable from the entrance, each with the cell it was reached from (-1: the start, -2: not reached). */
function flood(g: Grid, start: { x: number; y: number }): Int32Array {
  const from = new Int32Array(g.nx * g.ny).fill(-2);
  const first = startCell(g, start);
  if (first < 0) return from;
  const queue = new Int32Array(from.length);
  let end = 1;
  queue[0] = first;
  from[first] = -1;
  const visit = (k: number, by: number) => {
    if (g.blocked[k] || from[k] !== -2) return;
    from[k] = by;
    queue[end++] = k;
  };
  for (let at = 0; at < end; at++) {
    const k = queue[at]!;
    const i = k % g.nx;
    if (i > 0) visit(k - 1, k);
    if (i < g.nx - 1) visit(k + 1, k);
    if (k >= g.nx) visit(k - g.nx, k);
    if (k + g.nx < from.length) visit(k + g.nx, k);
  }
  return from;
}

const overlaps = (g: Grid, k: number, r: Rect) => {
  const x = g.x0 + (k % g.nx) * STEP;
  const y = g.y0 + Math.floor(k / g.nx) * STEP;
  return x < r[0] + r[2] && x + WALKER.w > r[0] && y < r[1] + r[3] && y + WALKER.h > r[1];
};

/** The cells next to a goal (for a door: beside it, not in it) that pass `ok`. */
function beside(g: Grid, goal: Goal, ok: (k: number) => boolean): number[] {
  const [a, b, c, d] = cells(g, goal.area);
  const out: number[] = [];
  for (let j = c; j <= d; j++)
    for (let i = a; i <= b; i++) {
      const k = j * g.nx + i;
      if (ok(k) && !(goal.door && overlaps(g, k, goal.door))) out.push(k);
    }
  return out;
}

/** From this side of the door, without going through it, can one get away from it? */
function leadsAway(g: Grid, goal: Goal): boolean {
  const [dx, dy, dw, dh] = goal.door!;
  const queue = beside(g, goal, (k) => !g.blocked[k]);
  const seen = new Set(queue);
  for (let at = 0; at < queue.length; at++) {
    const k = queue[at]!;
    const i = k % g.nx;
    const x = g.x0 + i * STEP;
    const y = g.y0 + Math.floor(k / g.nx) * STEP;
    if (Math.max(dx - x - WALKER.w, x - dx - dw, dy - y - WALKER.h, y - dy - dh) >= DOOR_DEPTH) return true;
    for (const n of [i > 0 ? k - 1 : -1, i < g.nx - 1 ? k + 1 : -1, k - g.nx, k + g.nx])
      if (n >= 0 && n < g.blocked.length && !g.blocked[n] && !seen.has(n) && !overlaps(g, n, goal.door!)) {
        seen.add(n);
        queue.push(n);
      }
  }
  return false;
}

function goalsOf(map: WalkMap, pieces: readonly WalkPiece[]): Goal[] {
  const goals: Goal[] = [];
  for (const d of map.doors) {
    const [x, y, w, h] = d.rect;
    const sides: Rect[] =
      d.axis === 'ns'
        ? [
            [x, y - REACH, w, REACH],
            [x, y + h, w, REACH],
          ]
        : [
            [x - REACH, y, REACH, h],
            [x + w, y, REACH, h],
          ];
    for (const area of sides)
      goals.push({ kind: 'door', id: d.id, area, n: 1, mark: [x + w / 2, y + h / 2], door: d.rect });
  }
  for (const p of pieces)
    for (const s of p.seats) {
      const [x, y, w, h] = s.rect;
      goals.push({
        kind: 'seat',
        id: s.id,
        area: [x - REACH, y - REACH, w + 2 * REACH, h + 2 * REACH],
        n: s.n ?? 1,
        mark: [x + w / 2, y + h / 2],
      });
    }
  return goals;
}

const keyOf = (goal: Goal) => (goal.door ? `${goal.id}@${goal.area[0]},${goal.area[1]}` : goal.id);

const reachable = (g: Grid, from: Int32Array, goal: Goal) =>
  beside(g, goal, (k) => from[k] !== -2).length > 0 && (!goal.door || leadsAway(g, goal));

/** The floor as it was, and what could be reached on it. */
function look(map: WalkMap, pieces: readonly WalkPiece[], base = bare(map)) {
  const grid = withPieces(base, pieces);
  const from = flood(grid, map.start);
  const no = new Set<string>();
  for (const goal of goalsOf(map, pieces)) if (!reachable(grid, from, goal)) no.add(keyOf(goal));
  return { base, grid, from, no };
}

/** The goals of `after` that could be reached before the drop (a new seat counts as reachable) and now cannot. */
function newlyLost(map: WalkMap, was: ReturnType<typeof look>, after: readonly WalkPiece[]) {
  const grid = withPieces(was.base, after);
  const from = flood(grid, map.start);
  const goals = goalsOf(map, after).filter((goal) => !was.no.has(keyOf(goal)) && !reachable(grid, from, goal));
  return { grid, from, goals };
}

function trail(g: Grid, from: Int32Array, k: number): [number, number][] {
  const out: [number, number][] = [];
  for (; k >= 0; k = from[k]!)
    out.push([g.x0 + (k % g.nx) * STEP + WALKER.w / 2, g.y0 + Math.floor(k / g.nx) * STEP + WALKER.h / 2]);
  return out.reverse();
}

/** What the drop that turned `before` into `after` closed off; `lost` is empty when it closed nothing. */
export function checkWalkway(map: WalkMap, before: readonly WalkPiece[], after: readonly WalkPiece[]): WalkResult {
  const was = look(map, before);
  const now = newlyLost(map, was, after);
  const lost = new Map<string, Lost>();
  for (const goal of now.goals)
    lost.set(goal.id, { kind: goal.kind, id: goal.id, n: goal.n, x: goal.mark[0], y: goal.mark[1] });
  const result: WalkResult = { lost: [...lost.values()], floor: [], path: [] };
  if (!lost.size) return result;

  // the floor that is gone, as one rectangle for each run along a row
  const { grid: g, from } = now;
  for (let j = 0; j < g.ny; j++)
    for (let i = 0, first = -1; i <= g.nx; i++) {
      const k = j * g.nx + i;
      const gone = i < g.nx && !g.blocked[k] && from[k] === -2 && was.from[k] !== -2;
      if (gone && first < 0) first = i;
      else if (!gone && first >= 0) {
        result.floor.push([g.x0 + first * STEP, g.y0 + j * STEP, (i - 1 - first) * STEP + WALKER.w, WALKER.h]);
        first = -1;
      }
    }

  const end = now.goals.find((q) => q.kind === 'door') ?? now.goals[0]!;
  // (a seat that was just placed did not exist before: the way is to where it stands)
  const near = beside(was.grid, end, (k) => was.from[k] !== -2);
  if (near.length) result.path = trail(was.grid, was.from, near[Math.floor(near.length / 2)]!);
  return result;
}

/**
 * The spot nearest to `at` where the piece may stand (`make` answers null where it may not) and closes nothing that was
 * open before the drop. Null when there is none within `radius`.
 */
export function nearestOpenSpot(
  map: WalkMap,
  before: readonly WalkPiece[],
  others: readonly WalkPiece[],
  at: { x: number; y: number },
  make: (x: number, y: number) => WalkPiece | null,
  radius = 160,
): { x: number; y: number } | null {
  const was = look(map, before);
  const spots: [number, number][] = [];
  for (let dy = -radius; dy <= radius; dy += 4)
    for (let dx = -radius; dx <= radius; dx += 4) if (Math.hypot(dx, dy) <= radius) spots.push([dx, dy]);
  spots.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  const base = withPieces(was.base, others);
  const otherGoals = goalsOf(map, others);
  let tries = 0;
  const until = performance.now() + 1500;
  for (const [dx, dy] of spots) {
    const x = at.x + dx;
    const y = at.y + dy;
    const piece = make(x, y);
    if (!piece) continue;
    // each try floods the whole floor: stop long before a person would give up waiting
    if (tries++ >= 400 || performance.now() > until) break;
    const grid = withPieces(base, [piece]);
    const from = flood(grid, map.start);
    const closed = (goal: Goal) => !was.no.has(keyOf(goal)) && !reachable(grid, from, goal);
    if (!goalsOf(map, [piece]).some(closed) && !otherGoals.some(closed)) return { x, y };
  }
  return null;
}
