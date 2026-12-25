import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tableSize } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { instantiateWorld } from '../src/lib/browser-wasm';
import { type FootPiece, footBlocked, indexFeet } from '../src/world/table-top';

type Box = [number, number, number, number];
type Query = { foot: Box; top: boolean; skip?: number };
type Piece = Parameters<typeof indexFeet>[0][number];
const module = new WebAssembly.Module(readFileSync(join(__dirname, '../src/lib/generated/world.wasm')));
const world = instantiateWorld(module);

// 300 live pieces, including a tight group around the first chair, tables and pieces with multiple feet.
const pieces: Piece[] = Array.from({ length: 300 }, (_, i) => {
  const x = i < 21 ? 64 + (i % 3) * 16 : (i % 20) * 30 - 140.5;
  const y = i < 21 ? 48 + Math.floor(i / 3) * 16 : Math.floor(i / 20) * 35 + 160;
  const table = i >= 21 && i % 7 === 0;
  const w = table ? 46 : 16;
  const h = table ? 39 : 16;
  const foot = table ? 33 : 6;
  const p = { id: i + 1, item: table ? 'table-wood' : 'chair', x, y };
  const solids: Box[] = [[x, y - foot, w, foot]];
  if (i > 21 && !table && i % 11 === 0) solids.push([x + 3, y - 16, 10, 4]);
  return { p, w, h, solids };
});

// The worst case: all 20 positions of a duplicate are occupied. A restore does not test against other candidates.
const duplicate: Query[] = [];
for (const k of [0, 1, -1, 2, -2, 3, -3]) {
  for (const dx of k ? [0, 16, -16] : [16, -16]) {
    duplicate.push({ foot: [80 + dx, 90 + k * 16, 16, 6], top: false });
  }
}
const restore: Query[] = pieces.map(({ p }, i) => ({
  foot: [p.x + (i % 3) * 10, p.y - 4, 12, 4],
  top: i % 4 === 0,
}));
const walk: Query[] = pieces.map(({ p }, i) => ({
  foot: [p.x + (i % 4) * 5, p.y - 4 + (i % 3) * 2, 10, 4],
  top: false,
  skip: i % 5 === 0 ? p.id : undefined,
}));

// Original decorBlocks rebuilt this list on every candidate. Walking never made the projection.
function project({ p, w, h, solids }: Piece): FootPiece {
  return { id: p.id, item: p.item, x: p.x, y: p.y, w, h, solids };
}

function walking({ foot: [l, t, w, h], skip }: Query) {
  const blocked = (s: Box) => l < s[0] + s[2] && l + w > s[0] && t < s[1] + s[3] && t + h > s[1];
  for (const q of pieces) {
    if (q.p.id === skip) continue;
    for (const f of q.solids) if (blocked(f)) return true;
  }
  return false;
}

function pack(view: DataView, pos: number, box: Box, id: number, flag: boolean) {
  const [x, y, w, h] = box;
  view.setFloat64(pos, x, true);
  view.setFloat64(pos + 8, y, true);
  view.setFloat64(pos + 16, x + w, true);
  view.setFloat64(pos + 24, y + h, true);
  view.setFloat64(pos + 32, id, true);
  view.setFloat64(pos + 40, Number(flag), true);
}

function snapshot() {
  const buf = new Uint8Array(pieces.reduce((n, p) => n + p.solids.length * 80, 0));
  const view = new DataView(buf.buffer);
  let pos = 0;
  for (const { p, w, h, solids } of pieces) {
    const table = !!tableSize(p.item);
    for (const f of solids) {
      pack(view, pos, f, p.id, table);
      if (table) {
        view.setFloat64(pos + 48, p.x, true);
        view.setFloat64(pos + 56, p.y - h, true);
        view.setFloat64(pos + 64, p.x + w, true);
        view.setFloat64(pos + 72, p.y - h + h, true);
      }
      pos += 80;
    }
  }
  return buf;
}

// No persistent Wasm state. Copy the snapshot and queries in, call Wasm, and copy the result back out each time.
function batch(bytes: Uint8Array, queries: Query[]) {
  world.bytes().set(bytes);
  const view = world.scratchView();
  let pos = bytes.length;
  for (const q of queries) {
    pack(view, pos, q.foot, q.skip ?? Number.NaN, q.top);
    pos += 48;
  }
  const n = world.wasm.world_floor_preview(bytes.length / 80, queries.length);
  if (n !== queries.length) throw Error('Unexpected result size');
  return world.bytes().slice(pos, pos + n);
}

function variants(queries: Query[]) {
  const indexed = indexFeet(pieces);
  const bytes = snapshot();
  const scan = ({ foot, top, skip }: Query) => footBlocked(foot, top, pieces.map(project), skip);
  function check(fn: (q: Query) => boolean) {
    const result = new Uint8Array(queries.length);
    for (let i = 0; i < queries.length; i++) result[i] = Number(fn(queries[i]!));
    return result;
  }
  function query(hit: typeof indexed) {
    return check((q) => hit(q.foot, q.top, q.skip));
  }
  const runs = {
    original: () => check(queries === walk ? walking : scan),
    indexed: () => query(indexed),
    indexedCold: () => query(indexFeet(pieces)),
  };
  // Movement is sequential. Batching future steps would measure an invalid shortcut.
  if (queries === walk) return runs;
  return { ...runs, wasm: () => batch(bytes, queries), wasmCold: () => batch(snapshot(), queries) };
}

const cases = { duplicate, restore, walk };
it('matches every original decision with fresh and reused snapshots', () => {
  for (const queries of Object.values(cases)) {
    const runs = variants(queries);
    const expected = runs.original();
    for (const run of Object.values(runs)) expect(run()).toEqual(expected);
  }
  expect(world.wasm.world_floor_preview(601, 1)).toBe(-1);
  expect(world.wasm.world_floor_preview(1, 301)).toBe(-1);
});

it.runIf(process.env.FLOOR_BENCH === '1')('measures furniture checks including adapters', () => {
  for (const [name, queries] of Object.entries(cases)) {
    const runs = Object.entries(variants(queries));
    const samples = new Map<string, number[]>();
    for (let round = -10; round < 51; round++) {
      runs.push(runs.shift()!);
      for (const [kind, run] of runs) {
        const t = performance.now();
        const result = run();
        const us = (performance.now() - t) * 1000;
        if (result.length !== queries.length) throw Error('Invalid length');
        if (round < 0) continue;
        if (!samples.has(kind)) samples.set(kind, []);
        samples.get(kind)!.push(us);
      }
    }
    for (const [kind, times] of samples) {
      times.sort((a, b) => a - b);
      const median = times[25]!.toFixed(2);
      const p95 = times[48]!.toFixed(2);
      console.log(`floor ${name} n=${queries.length} ${kind} median=${median}us p95=${p95}us`);
    }
  }
});
