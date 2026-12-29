import { DEFAULT_LOOK, EMPTY_LAYOUT } from '@tangwong/protocol';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import * as A from '../src/art/art.js';
import { type Pose, poseFrame, type SeatKind, seatPhase } from '../src/art/poses';
import * as loader from '../src/lib/browser-wasm';
import { type Ent, HouseSession } from '../src/lib/house';
import { LocalMedia } from '../src/lib/media';
import { Mesh } from '../src/lib/rtc';
import { mode } from '../src/lib/store';
import { World } from '../src/world/engine';
import { doorInView, lightInView, personInView, poseStep } from '../src/world/idle-view';

const view = { x0: 100, y0: 100, x1: 400, y1: 300 };

describe('what an idle map looks at', () => {
  it('counts a person whose body reaches into the view, and nobody further away', () => {
    const seen = (x: number, y: number) => personInView({ x, y }, view, 5);
    expect([seen(250, 200), seen(60, 200), seen(440, 200)]).toEqual([true, true, true]);
    // (feet a little above the view: the shadow; well below it: the head and a carried piece)
    expect([seen(250, 85), seen(250, 385)]).toEqual([true, true]);
    expect([seen(40, 200), seen(460, 200), seen(250, 60), seen(250, 420)]).toEqual([false, false, false, false]);
  });

  it('reaches further when zoomed out, as a name tag keeps its size on the screen', () => {
    expect(personInView({ x: 280 + 300, y: 200 }, view, 1)).toBe(true);
    expect(personInView({ x: 280 + 300, y: 200 }, view, 4)).toBe(false);
    // a tall piece over the head lifts the tag with it
    expect(personInView({ x: 250, y: 300 + 120 }, view, 4)).toBe(false);
    expect(personInView({ x: 250, y: 300 + 120 }, view, 4, 90)).toBe(true);
  });

  it('counts doors and lights that reach into the view', () => {
    const door = (px: number, top: number, side: 'n' | 'w' = 'n') => doorInView({ px, top, side }, view);
    expect([door(200, 200), door(50, 200), door(420, 200, 'w')]).toEqual([true, true, true]);
    expect([door(20, 200), door(450, 200), door(200, 20), door(200, 350)]).toEqual([false, false, false, false]);
    expect(lightInView({ x: 80, y: 200, r: 30 }, view)).toBe(true);
    expect(lightInView({ x: 60, y: 200, r: 30 }, view)).toBe(false);
  });

  it.each(['phone', 'read'] as const)('numbers every picture of someone with a %s, standing or seated', (pose) => {
    const pictures = new Map<number, string>();
    for (let t = 0; t < 9000; t += 10) {
      const now = JSON.stringify([poseFrame(pose, 'down', t), seatPhase(pose satisfies SeatKind, t)]);
      const step = poseStep(pose, t)!;
      expect(pictures.get(step) ?? now).toBe(now);
      pictures.set(step, now);
    }
    expect(pictures.size).toBeGreaterThan(20);
  });

  it('has no steps for a pose that moves all the time', () => {
    for (const pose of ['sleep', 'fish', 'chop'] satisfies Pose[]) expect(poseStep(pose, 500)).toBeNull();
  });
});

/** A real map on fake time, with a counter of the times it was painted (every paint first fills the whole canvas). */
function idleMap(opts: { map?: 'v1' | 'v3'; at?: { x: number; y: number }; dark?: boolean } = {}) {
  vi.useFakeTimers();
  vi.spyOn(loader, 'worldWasm').mockReturnValue(undefined);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('devicePixelRatio', 1);
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
  const previous = mode.value;
  mode.value = opts.dark ? 'night' : 'day';
  const canvas = document.createElement('canvas');
  const plain = canvas.getContext('2d')!;
  const drawing = (own: Record<string, unknown>) =>
    new Proxy(plain, { get: (target, key) => own[String(key)] ?? Reflect.get(target, key) });
  const createRadialGradient = () => ({ addColorStop: () => undefined });
  const fill = vi.fn();
  // (the layer of the night is filled whole on every paint too: only the map's own canvas is counted)
  const map = drawing({ createRadialGradient, fillRect: fill });
  const layer = drawing({ createRadialGradient });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    return (this === canvas ? map : layer) as never;
  });
  vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 900, 600));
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
    A.useMap('v1');
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  if (opts.map === 'v3') {
    house.map.value = 'v3';
    world.setLayout({ ...EMPTY_LAYOUT, map: 'v3', land: [{ id: 1, x: 0, y: 0, w: 64, h: 40 }] });
  }
  if (opts.at) Object.assign(world.self, opts.at);
  const friend = (at: { x: number; y: number }, more: Partial<Ent> = {}): Ent => {
    const e: Ent = {
      sid: 7,
      uid: 'bob',
      name: 'บ๊อบ',
      look: DEFAULT_LOOK,
      role: 'member',
      ...at,
      tx: at.x,
      ty: at.y,
      dir: 'down',
      zone: 'yard',
      status: 'free',
      mic: false,
      cam: false,
      share: false,
      sit: false,
      lock: false,
      call: false,
      label: '',
      ring: 112,
      pair: 0,
      pose: '',
      carry: '',
      walk: 0,
      moving: false,
      ...more,
    };
    house.ents.set(e.sid, e);
    return e;
  };
  const paints = (ms: number) => {
    fill.mockClear();
    vi.advanceTimersByTime(ms);
    return fill.mock.calls.filter(([x, y, w, h]) => x === 0 && y === 0 && w === canvas.width && h === canvas.height)
      .length;
  };
  world.start();
  return { world, house, media, friend, paints, settle: () => vi.advanceTimersByTime(8000) };
}
/** People sway to a new picture every 300 ms: that is all a still map repaints for. */
const SWAY = { from: 9, to: 12 };
const near = (w: World) => ({ x: w.self.x + 30, y: w.self.y + 10 });
const far = (w: World) => ({ x: w.self.x + 3000, y: w.self.y });

describe('an idle map', () => {
  it('repaints a new house only for the sway of its people, though the first house has its TV there', () => {
    const { world, paints, settle } = idleMap({ map: 'v3', at: { x: 520, y: 130 } });
    settle();
    expect(A.MAP.base).toBe(false);
    expect(world.self.x).toBe(520);
    const n = paints(3000);
    expect(n).toBeGreaterThanOrEqual(SWAY.from);
    expect(n).toBeLessThanOrEqual(SWAY.to);
  });

  it("follows the beat of the first house's TV while the TV is in view", () => {
    const { paints, settle } = idleMap({ at: { x: 520, y: 130 } });
    settle();
    const n = paints(3000);
    expect(n).toBeGreaterThan(30);
    expect(n).toBeLessThan(60);
  });

  it('does not repaint for a dark theme, a camera or anything a friend does out of sight', () => {
    const { world, house, friend, paints, settle } = idleMap({ dark: true });
    settle();
    expect(paints(3000)).toBeLessThanOrEqual(SWAY.to);
    const bob = friend(near(world), { cam: true });
    settle();
    expect(paints(3000)).toBeLessThanOrEqual(SWAY.to);
    house.ents.delete(bob.sid);
    const away = friend(far(world), {
      cam: true,
      pose: 'sleep',
      emote: { e: 'wave', until: Number.POSITIVE_INFINITY },
    });
    settle();
    expect(paints(3000)).toBeLessThanOrEqual(SWAY.to);
    let walked = 0;
    for (let i = 0; i < 24; i++) {
      away.tx += 10;
      walked += paints(125);
    }
    expect(away.x).toBeGreaterThan(world.self.x + 3150);
    expect(walked).toBeLessThanOrEqual(SWAY.to + 2);
  });

  it('paints every frame of a friend who walks in view, from the moment they come into sight', () => {
    const { world, friend, paints, settle } = idleMap();
    const bob = friend({ x: world.self.x + 600, y: world.self.y });
    settle();
    expect(paints(1000)).toBeLessThan(6);
    // (they glide: 70 px a second at the least)
    bob.tx = world.self.x + 590;
    vi.advanceTimersByTime(300);
    Object.assign(bob, { x: world.self.x + 100, tx: world.self.x + 20 });
    expect(paints(500)).toBeGreaterThan(20);
    expect(bob.x).toBeLessThan(world.self.x + 100);
  });

  it('repaints for each picture of a phone in view, and all the time for someone asleep there', () => {
    const { world, friend, paints, settle } = idleMap();
    const bob = friend(near(world), { pose: 'phone', sit: true });
    settle();
    const phone = paints(3000);
    expect(phone).toBeGreaterThan(17);
    expect(phone).toBeLessThan(35);
    bob.pose = 'sleep';
    settle();
    expect(paints(3000)).toBeGreaterThan(60);
  });
});
