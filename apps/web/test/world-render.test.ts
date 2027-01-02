import { type Area, DEFAULT_LOOK } from '@tangwong/protocol';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import * as loader from '../src/lib/browser-wasm';
import { HouseSession } from '../src/lib/house';
import { LocalMedia } from '../src/lib/media';
import { Mesh } from '../src/lib/rtc';
import { staleBuild } from '../src/lib/stale-build';
import { mode, toasts } from '../src/lib/store';
import { arrivalAt } from '../src/world/area-door';
import { World } from '../src/world/engine';

/** Exercise the real simulation and frame loop without a server or a wall clock. */
function phone() {
  vi.useFakeTimers();
  vi.spyOn(loader, 'worldWasm').mockReturnValue(undefined);
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  vi.stubGlobal('devicePixelRatio', 3);
  const previous = mode.value;
  mode.value = 'day';
  const canvas = document.createElement('canvas');
  const paint = vi.fn();
  const context = new Proxy(canvas.getContext('2d')!, {
    get: (target, key) => (key === 'drawImage' ? paint : Reflect.get(target, key)),
  });
  vi.spyOn(canvas, 'getContext').mockReturnValue(context);
  const size = vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 375, 810));
  const house = new HouseSession('test', 'alice');
  const media = new LocalMedia();
  const mesh = new Mesh(house, media);
  const world = new World(canvas, {
    house,
    media,
    mesh,
    me: { uid: 'alice', name: 'อลิส', look: DEFAULT_LOOK },
    status: () => 'free',
    label: () => '',
    pair: () => 0,
    inCall: () => false,
    locked: () => false,
    onPerson: vi.fn(),
  });
  onTestFinished(() => {
    world.stop();
    mesh.closeAll();
    media.stopAll();
    house.close();
    mode.value = previous;
    localStorage.removeItem('tw-power-save');
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  world.start();
  const frame = () => vi.advanceTimersToNextFrame();
  frame();
  return { world, house, canvas, size, frame, paint };
}

it('restores the saved preference on a narrow phone before the first paint', () => {
  localStorage.setItem('tw-power-save', 'true');
  const { world, canvas, frame } = phone();
  frame();
  expect(world.powerSave.value).toBe(true);
  expect(world.zoomLevel.value).toBe(2);
  expect([canvas.width, canvas.height]).toEqual([375, 810]);
});

it('applies the power setting at the next frame and defers rotation under a full-screen panel', () => {
  const { world, canvas, size, frame } = phone();
  expect([canvas.width, canvas.height]).toEqual([750, 1620]);
  world.setCovered(true);
  size.mockReturnValue(new DOMRect(0, 0, 810, 375));
  world.setPowerSave(true);
  frame();
  expect([canvas.width, canvas.height]).toEqual([750, 1620]);
  world.setCovered(false);
  frame();
  expect([canvas.width, canvas.height]).toEqual([810, 375]);
  expect(localStorage.getItem('tw-power-save')).toBe('true');
  world.setPowerSave(false);
  frame();
  expect([canvas.width, canvas.height]).toEqual([1620, 750]);
});

it('still runs touch movement between power-saving paints and clears the held pose on the first step', () => {
  const { world, paint, frame } = phone();
  expect(world.goToZone('yard')).toBe(true);
  world.setPowerSave(true);
  world.setPose('read');
  world.setStick(0.1, 0);
  frame();
  expect(world.self.moving).toBe(false);
  expect(world.pose.value).toBe('read');
  paint.mockClear();
  const start = world.self.x;
  world.setStick(0.8, 0);
  frame();
  expect(world.self.x).toBeGreaterThan(start);
  expect(world.pose.value).toBe('');
  expect(paint).not.toHaveBeenCalled();
  frame();
  expect(paint).toHaveBeenCalled();
  expect(world.self.dir).toBe('right');
  world.setStick(0, 0);
  frame();
  expect(world.self.moving).toBe(false);
});

it('retains the user zoom through hidden-tab rotation and a collapsed viewport', () => {
  const { world, canvas, size, frame } = phone();
  const start = world.zoomLevel.value;
  world.zoom(1);
  vi.advanceTimersByTime(640);
  const zoom = world.zoomLevel.value;
  expect(zoom).toBeGreaterThan(start);
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  document.dispatchEvent(new Event('visibilitychange'));
  size.mockReturnValue(new DOMRect(0, 0, 810, 375));
  world.setPowerSave(true);
  frame();
  expect(canvas.width).toBe(750);
  size.mockReturnValue(new DOMRect());
  hidden.mockReturnValue(false);
  document.dispatchEvent(new Event('visibilitychange'));
  frame();
  expect(canvas.width).toBe(750);
  size.mockReturnValue(new DOMRect(0, 0, 810, 375));
  vi.advanceTimersByTime(48);
  expect(canvas.width).toBe(810);
  expect(world.zoomLevel.value).toBeCloseTo(zoom);
});

it('pans the camera while decorating and stops movement on focus loss', () => {
  const { world, frame } = phone();
  expect(world.goToZone('yard')).toBe(true);
  world.setDecorMode(true);
  const start = world.self.x;
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight' }));
  frame();
  expect(world.self.x).toBe(start);
  world.setDecorMode(false);
  frame();
  expect(world.self.x).toBeGreaterThan(start);
  window.dispatchEvent(new Event('blur'));
  frame();
  expect(world.self.moving).toBe(false);
  expect(world.goToZone('unknown-room')).toBe(false);
  expect(world.zone.value.id).toBe('yard');
});

it('stands at the door of the whisper room when the house keeps me out, and tells it where I am', () => {
  const { world, house, frame } = phone();
  const sent = vi.spyOn(house, 'send');
  const moved = vi.spyOn(house, 'sendMove');
  // a refusal that comes after I walked on changes nothing
  expect(world.goToZone('yard')).toBe(true);
  frame();
  world.pushOutOfWhisper();
  expect(world.zone.value.id).toBe('yard');
  expect(world.goToZone('whisper')).toBe(true);
  frame();
  expect(world.zone.value.id).toBe('whisper');
  const inside = { x: world.self.x, y: world.self.y };
  world.pushOutOfWhisper();
  expect(world.zone.value.id).toBe('wdoor');
  expect(sent.mock.lastCall?.[0]).toMatchObject({ t: 'state', zone: 'wdoor' });
  expect(moved.mock.lastCall?.[0]).toMatchObject({ x: world.self.x, y: world.self.y });
  expect({ x: world.self.x, y: world.self.y }).not.toEqual(inside);
});

it('avoids repainting the hidden map on input and wakes immediately on dismissal', () => {
  const { world, paint, frame } = phone();
  world.setCovered(true);
  paint.mockClear();
  vi.advanceTimersByTime(500);
  window.dispatchEvent(new Event('pointermove'));
  vi.advanceTimersByTime(32);
  expect(paint).not.toHaveBeenCalled();
  world.setCovered(false);
  frame();
  expect(paint).toHaveBeenCalled();
});

it('uses a separate walkable floor for each stop and returns to the map on view change', () => {
  const { world } = phone();
  for (const level of ['upstairs', 'rooftop', 'backyard'] as const) {
    world.visitLevel(level);
    expect(world.zone.value.id).toBe(level);
    vi.advanceTimersByTime(300);
    expect(world.self.sit).toBe(false);
  }
  world.setDisplay('office');
  expect(world.zone.value.id).not.toBe('backyard');
});

function press(canvas: HTMLCanvasElement, type: string, x: number, y: number, id = 1) {
  canvas.dispatchEvent(
    new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, button: 0 }),
  );
}

it('discards pending land when switching tools and keeps the brush size separate from the box', () => {
  const { world, canvas } = phone();
  const tap = () => {
    press(canvas, 'pointerdown', 180, 400);
    press(canvas, 'pointerup', 180, 400);
  };
  world.setBuildMode(true);
  world.setBuildTool('land');
  world.setBrushSize(3);
  tap();
  tap();
  expect(world.paintCount.value).toBe(9);
  expect(world.ghost.value).toMatchObject({ action: 'add', pinned: true, rect: { w: 3, h: 3 } });

  world.setLandMode('box');
  expect(world.paintCount.value).toBe(0);
  expect(world.ghost.value).toBeNull();
  tap();
  expect(world.paintCount.value).toBe(1);

  world.setLandMode('erase');
  tap();
  // The built-in house is not a plot that can be erased.
  expect(world.paintCount.value).toBe(0);
  expect(world.confirmGhost()).toBe(false);
  world.setLandMode('brush');
  tap();
  expect(world.paintCount.value).toBe(9);
});

it('a short tap on the floor still walks and does not free the camera', () => {
  const { world, canvas, frame } = phone();
  expect(world.looking.value).toBe(false);
  // a tap: it walks on release and does not free the camera
  press(canvas, 'pointerdown', 180, 400);
  press(canvas, 'pointermove', 183, 402);
  expect(world.looking.value).toBe(false);
  press(canvas, 'pointerup', 183, 402);
  frame();
  expect(world.looking.value).toBe(false);
  expect(world.self.moving).toBe(true);
});

it('keeps the player where they are while the camera looks around', () => {
  const { world, canvas, frame } = phone();
  const spot = { x: world.self.x, y: world.self.y };
  // a drag: the camera is free, the player stays
  press(canvas, 'pointerdown', 180, 400);
  press(canvas, 'pointermove', 150, 360);
  expect(world.looking.value).toBe(true);
  press(canvas, 'pointerup', 150, 360);
  frame();
  expect(world.looking.value).toBe(true);
  expect({ x: world.self.x, y: world.self.y }).toEqual(spot);
  // the pill (and the recenter button) follow me again
  world.endLook();
  expect(world.looking.value).toBe(false);
});

it('zooms in close on me when asked to come back, even when the camera is already there', () => {
  const { world, frame } = phone();
  world.recenter();
  for (let i = 0; i < 60; i++) frame();
  expect(world.zoomLevel.value).toBe(5);
  expect(world.looking.value).toBe(false);
  world.recenter();
  frame();
  expect(world.zoomLevel.value).toBe(5);
});

it('follows me again when I start walking with the keys or the joystick', () => {
  const { world, canvas, frame } = phone();
  const look = () => {
    press(canvas, 'pointerdown', 180, 400);
    press(canvas, 'pointermove', 140, 400);
    press(canvas, 'pointerup', 140, 400);
    expect(world.looking.value).toBe(true);
  };
  look();
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight' }));
  frame();
  window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowRight' }));
  expect(world.looking.value).toBe(false);
  look();
  world.setStick(1, 0);
  frame();
  world.setStick(0, 0);
  expect(world.looking.value).toBe(false);
  // decorating takes over the camera too
  look();
  world.setDecorMode(true);
  expect(world.looking.value).toBe(false);
});

it('uses the same first matching talk group for the name tag as for voice, then clears the mark on departure', () => {
  const { house, canvas, frame } = phone();
  house.sid.value = 7;
  house.groups.value = new Map([
    [2, [7, 8]],
    [3, [7, 9]],
  ]);
  frame();
  expect(canvas.dataset.grpMarks).toBe('7:2');
  house.groups.value = new Map([[3, [7, 9]]]);
  frame();
  expect(canvas.dataset.grpMarks).toBe('7:3');
  house.groups.value = new Map();
  frame();
  expect(canvas.dataset.grpMarks).toBe('');
});

describe('a house with an area beside it', () => {
  const garden: Area = { id: 1, name: 'สวนผัก', icon: 'sprout', size: 'm', door: 's', floor: 'grass', kind: 'veg' };
  const withGarden = async () => {
    vi.stubGlobal('Path2D', class {});
    const all = phone();
    all.house.areas.value = [garden];
    await all.world.loadGates();
    all.frame();
    return { ...all, gates: all.world.gates! };
  };
  const spot = ({ self }: World) => ({ x: self.x, y: self.y });

  it('fetches the part about areas only when there is one, and puts its door on the map', async () => {
    const { world, house, frame } = phone();
    frame();
    expect(world.gates).toBeNull();
    house.areas.value = [garden];
    await world.loadGates();
    expect(world.gates?.list()).toMatchObject([{ side: 's', area: 1 }]);
  });

  it('tries again after that part could not be fetched', async () => {
    onTestFinished(() => {
      vi.doUnmock('../src/world/area-door');
      staleBuild.value = false;
    });
    vi.doMock('../src/world/area-door', () => {
      throw new Error('offline');
    });
    const { world } = phone();
    await world.loadGates();
    expect([world.gates, staleBuild.value]).toEqual([null, true]);
    vi.doUnmock('../src/world/area-door');
    await world.loadGates();
    expect(world.gates).not.toBeNull();
  });

  it('goes there once, and comes back by walking through the door between the two', async () => {
    const { world, house, gates, frame } = await withGarden();
    const [out] = gates.list();
    const ask = vi.spyOn(house, 'goArea').mockImplementation(async (id) => {
      house.area.value = id;
      return true;
    });
    const then = vi.fn();
    world.goToArea(1, then);
    world.goToArea(1);
    await vi.advanceTimersByTimeAsync(300);
    expect(ask).toHaveBeenCalledOnce();
    expect(then).toHaveBeenCalledOnce();
    expect(world.zone.value.name).toBe('สวนผัก');
    const [back] = gates.list();
    expect(back).toMatchObject({ side: 'n', area: 0 });
    expect(world.self).toMatchObject({ ...arrivalAt(back!), dir: 'down' });
    // a step inside, then into the opening
    frame();
    Object.assign(world.self, { x: back!.x, y: back!.y });
    frame();
    await vi.advanceTimersByTimeAsync(300);
    expect(ask).toHaveBeenLastCalledWith(0);
    expect(house.area.value).toBe(0);
    expect(world.self).toMatchObject({ ...arrivalAt(out!), dir: 'up' });
  });

  it('stays where I am when the house does not let me in, and can be asked again', async () => {
    const { world, house } = await withGarden();
    const ask = vi.spyOn(house, 'goArea').mockResolvedValue(false);
    const before = spot(world);
    for (const times of [1, 2]) {
      world.goToArea(1);
      await vi.advanceTimersByTimeAsync(300);
      expect(ask).toHaveBeenCalledTimes(times);
    }
    expect(spot(world)).toEqual(before);
    expect(world.zone.value.name).not.toBe('สวนผัก');
    expect(toasts.value.map((t) => t.text)).toContain('ข้ามไปไม่ได้ตอนนี้ ลองอีกครั้ง');
  });
});

describe('the menu of a placed fridge', () => {
  const FRIDGE_AT = { id: 5, item: 'fridge-grey', x: 0, y: 0 };
  /** Stand in front of a fridge and open its menu with E. */
  async function atFridge() {
    const p = phone();
    expect(p.world.goToZone('yard')).toBe(true);
    await import('../src/world/usable');
    await vi.advanceTimersByTimeAsync(0);
    const { x, y } = p.world.self;
    const fridge = { ...FRIDGE_AT, x: x - 7, y: y - 8 };
    p.world.setDecor([fridge]);
    const run = (ms: number) => vi.advanceTimersByTime(ms);
    run(200);
    expect(p.world.nearUse.value?.id).toBe(5);
    expect(p.world.useNearby()).toBe(true);
    run(200);
    expect(p.world.fridgeMenu.value).toBe(true);
    return { ...p, fridge, run };
  }

  it('stays open beside the fridge, standing or sitting, and closes out of reach', async () => {
    const { world, run } = await atFridge();
    world.self.sit = true;
    run(200);
    expect(world.fridgeMenu.value).toBe(true);
    world.setStick(0, 0.8);
    run(120);
    expect(world.self.moving).toBe(true);
    expect(world.fridgeMenu.value).toBe(true);
    run(1000);
    expect(world.fridgeMenu.value).toBe(false);
    // the row somebody clicks at that very moment takes nothing and moves nobody
    const at = { x: world.self.x, y: world.self.y };
    world.setStick(0, 0);
    run(50);
    world.takeFromFridge('beer');
    expect(world.holding.value).toBe('');
    expect(world.self.y).toBeGreaterThanOrEqual(at.y);
  });

  it('closes when the fridge goes, and when I start to decorate or build', async () => {
    const { world, fridge, run } = await atFridge();
    const reopen = () => {
      world.setDecor([fridge]);
      expect(world.useNearby()).toBe(true);
      run(200);
      expect(world.fridgeMenu.value).toBe(true);
    };
    world.setDecor([]);
    run(200);
    expect(world.fridgeMenu.value).toBe(false);
    reopen();
    world.setDecorMode(true);
    run(200);
    expect(world.fridgeMenu.value).toBe(false);
    world.setDecorMode(false);
    reopen();
    world.takeFromFridge('corn');
    expect(world.fridgeMenu.value).toBe(false);
    expect(world.holding.value).toBe('corn');
  });
});
