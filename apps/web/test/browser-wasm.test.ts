import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Layout } from '@tangwong/protocol';
import { afterEach, expect, it, vi } from 'vitest';

function artifact(name: 'world' | 'audio') {
  const bytes = readFileSync(join(__dirname, `../src/lib/generated/${name}.wasm`));
  return { ok: true, arrayBuffer: async () => Uint8Array.from(bytes).buffer };
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it('loads world geometry on the first request only, preserves previews during loading and rebinds grown memory', async () => {
  const fetcher = vi.fn(async () => artifact('world'));
  vi.stubGlobal('fetch', fetcher);
  const { worldWasm } = await import('../src/lib/browser-wasm');
  const reference = await import('@tangwong/protocol');
  const { builderRules } = await import('../src/world/builder-rules');
  expect(fetcher).not.toHaveBeenCalled();
  const cold = builderRules();
  expect(cold.checkRoom).toBe(reference.checkRoom);
  expect(worldWasm()).toBeUndefined();
  await vi.waitFor(() => expect(worldWasm()).toBeDefined());
  const instance = worldWasm()!;
  const before = instance.scratchView();
  instance.wasm.memory.grow(1);
  expect(instance.scratchView().buffer).not.toBe(before.buffer);
  expect(instance.bytes().buffer).toBe(instance.scratchView().buffer);
  const rules = builderRules();
  expect(rules).not.toBe(cold);
  expect(builderRules()).toBe(rules);
  expect(fetcher).toHaveBeenCalledOnce();
  expect(fetcher.mock.calls[0]).toEqual([expect.stringContaining('world.wasm'), expect.anything()]);
  const plan = { t: 'room.plan' as const, plan: 'office-wing' };
  const layout: Layout = { ...reference.EMPTY_LAYOUT, map: 'v2' };
  expect(rules.checkPlan(layout, [], plan, 300)).toEqual(reference.checkPlan(layout, [], plan, 300));
  const built = {
    ...layout,
    land: [{ id: 1, x: 0, y: -24, w: 32, h: 24 }],
    rooms: [{ id: 4, x: 0, y: -24, w: 12, h: 12, floor: 0, wall: 0, name: '' }],
    walls: [{ id: 5, x: 1, y: -20, w: 9, h: 1 }],
  };
  const prefab = { t: 'room.prefab' as const, prefab: 'office-8', x: 14, y: -24 };
  expect(rules.checkPrefab(built, [], prefab, 300)).toEqual(reference.checkPrefab(built, [], prefab, 300));
  expect(rules.checkLandDel(built, 1, [])).toEqual(reference.checkLandDel(built, 1, []));
  for (let x = -1; x < 17; x++) {
    const wall = { x, y: -20, w: 1, h: 1 };
    const rect = { x, y: -22, w: 8, h: 8 };
    const decor = [{ x: 16 * x, y: -215 }];
    expect(rules.toggleDoor(built, x, -20)).toEqual(reference.toggleDoor(built, x, -20));
    expect(rules.checkWallDel(built, wall)).toEqual(reference.checkWallDel(built, wall));
    expect(rules.checkWall(built, { ...wall, w: 4 }, decor)).toEqual(
      reference.checkWall(built, { ...wall, w: 4 }, decor),
    );
    expect(rules.checkRoom(built, rect, decor)).toEqual(reference.checkRoom(built, rect, decor));
    expect(rules.checkRoomEdit(built, 4, rect, decor)).toEqual(reference.checkRoomEdit(built, 4, rect, decor));
    expect(rules.checkRoomMove(built, 4, x, -21, decor)).toEqual(reference.checkRoomMove(built, 4, x, -21, decor));
    expect(rules.checkCorridor(built, { ...rect, h: 2 }, decor)).toEqual(
      reference.checkCorridor(built, { ...rect, h: 2 }, decor),
    );
  }
});

it('keeps working offline and does not retry a failed fetch on every pointer event', async () => {
  const fetcher = vi.fn().mockResolvedValue({ ok: false });
  vi.stubGlobal('fetch', fetcher);
  const reference = await import('@tangwong/protocol');
  const { builderRules } = await import('../src/world/builder-rules');
  expect(builderRules().checkRoom).toBe(reference.checkRoom);
  await Promise.resolve();
  for (let i = 0; i < 20; i++) expect(builderRules().toggleDoor).toBe(reference.toggleDoor);
  expect(fetcher).toHaveBeenCalledOnce();
});

it('retries a failed speech download on later opt-in and shares only successful compiled code', async () => {
  const fetcher = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(artifact('audio'));
  vi.stubGlobal('fetch', fetcher);
  const { loadAudioModule } = await import('../src/lib/browser-wasm');
  expect(fetcher).not.toHaveBeenCalled();
  await expect(loadAudioModule()).rejects.toThrow('offline');
  const [a, b] = await Promise.all([loadAudioModule(), loadAudioModule()]);
  expect(a).toBe(b);
  expect(a).toBeInstanceOf(WebAssembly.Module);
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher.mock.calls[1]?.[0]).toContain('audio.wasm');
});

it('rejects a mismatched module before using any geometry or voice rules', async () => {
  const { instantiateWorld } = await import('../src/lib/browser-wasm');
  const audio = new WebAssembly.Module(await artifact('audio').arrayBuffer());
  expect(() => instantiateWorld(audio)).toThrow('Incomplete world module');
});
