import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import * as loader from '../src/lib/browser-wasm';
import { orderWork } from '../src/ui/team/work-order';
import { lampOf } from '../src/world/project-lamps';

const module = new WebAssembly.Module(readFileSync(join(__dirname, '../src/lib/generated/world.wasm')));
const today = '2026-12-31';
const sources = ['daily', 'project', 'board', 'meeting'] as const;
const items = Array.from({ length: 102 }, (_, i) => ({
  id: i,
  title: ['เปิดใหม่', 'early ✨', 'Mixed Case', 'ปีหน้า'][i % 4]!,
  source: sources[i % 4]!,
  detail: i % 2 ? 'Roadmap' : 'ทีม',
  due: ['', today, '2026-12-30', '2027-01-01', '2025-05-30'][i % 5]!,
  blocked: i % 3 === 0,
}));
afterEach(() => vi.restoreAllMocks());

it('matches TS search, date filters, counts and stable priorities with real Wasm and clears scratch data', () => {
  const instance = loader.instantiateWorld(module);
  const work = vi.fn(instance.wasm.world_work);
  const wasm = { ...instance, wasm: { ...instance.wasm, world_work: work } };
  const loaderSpy = vi.spyOn(loader, 'worldWasm');
  for (const query of ['', 'ทีม', ' early ✨ ROA ', 'เปิด', 'mIXEd', 'หายไป']) {
    for (const source of ['', ...sources] as const) {
      for (const filter of [0, 1, 2, 3]) {
        loaderSpy.mockReturnValue(undefined);
        const fallback = orderWork(items, today, source, filter, query);
        loaderSpy.mockReturnValue(wasm);
        const result = orderWork(items, today, source, filter, query);
        expect(work.mock.results.at(-1)?.value).toBe(fallback.shown.length);
        expect(result).toEqual(fallback);
      }
    }
  }
  expect(work).toHaveBeenCalledTimes(120);
  expect(instance.bytes().some(Boolean)).toBe(false);
  const long = [{ ...items[0]!, title: `${'ว'.repeat(33000)}tail` }];
  expect(orderWork(long, today, '', 0, 'tail').shown).toEqual(long);
  expect(work).toHaveBeenCalledTimes(120);
  expect(instance.bytes().some(Boolean)).toBe(false);
});

it('uses the same project priority on the map and office with the Rust module online or missing', () => {
  const instance = loader.instantiateWorld(module);
  const status = vi.fn(instance.wasm.world_work_status);
  const wasm = { ...instance, wasm: { ...instance.wasm, world_work_status: status } };
  const loaderSpy = vi.spyOn(loader, 'worldWasm');
  for (const [open, late, blocked] of [
    [0, 0, 0],
    [1, 0, 0],
    [2, 1, 0],
    [3, 1, 1],
  ] as const) {
    const room = { open, late, blocked, name: 'A', zone: 'meet', mine: 1, completed: 0 };
    loaderSpy.mockReturnValue(undefined);
    const fallback = lampOf(room);
    loaderSpy.mockReturnValue(wasm);
    expect(lampOf(room)).toEqual(fallback);
  }
  expect(status).toHaveBeenCalledTimes(4);
});
