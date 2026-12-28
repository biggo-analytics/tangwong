import { signal } from '@preact/signals';
import { DEFAULT_LOOK, type LifeView } from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { api } from '../src/lib/api';
import { HouseSession } from '../src/lib/house';
import type { MusicPlayer } from '../src/lib/music';
import { me } from '../src/lib/store';
import { LifeActivities } from '../src/ui/LifeActivities';
import { ambience, LifeScene } from '../src/ui/LifeScene';
import { houseDisplay } from '../src/ui/ViewPicker';
import type { World } from '../src/world/engine';
import { dogAt, drawHouseDog, lifeControls, openAppliance } from '../src/world/life-scene';

let root: HTMLElement;
let house: HouseSession;
const open = vi.fn();
const close = vi.fn();
const world = { pose: signal(''), say: vi.fn(), setPose: vi.fn(), hold: vi.fn() } as unknown as World;
const music = { panelOpen: signal(false), listen: vi.fn(), now: () => null } as unknown as MusicPlayer;
const show = (tab: string) =>
  act(() =>
    render(
      <>
        <LifeScene house={house} world={world} music={music} openTab={open} />
        <LifeActivities tab={tab} house={house} close={close} />
      </>,
      root,
    ),
  );
const update = (patch: Partial<LifeView>) =>
  act(() => {
    house.life.value = { ...house.life.value, ...patch };
  });
const btn = (label: string) => {
  const b = Array.from(root.querySelectorAll('button')).find(
    (el) => (el.getAttribute('aria-label') ?? el.textContent).trim() === label,
  );
  if (!b) throw new Error(label);
  return b;
};
const click = (label: string) =>
  act(async () => {
    btn(label).click();
    await Promise.resolve();
  });

beforeEach(() => {
  root = document.createElement('div');
  document.body.append(root);
  house = new HouseSession('abcdefghij', 'me');
  house.role.value = 'owner';
  house.status.value = 'open';
  vi.spyOn(house, 'send').mockImplementation(() => {});
  me.value = { uid: 'me', name: 'ฉัน', look: DEFAULT_LOOK };
  music.panelOpen.value = false;
});
afterEach(async () => {
  await act(() => render(null, root));
  root.remove();
  house.close();
  me.value = null;
  houseDisplay.value = 'map';
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('tracks the current walker in map space, and uses the dog’s resting position when no walker remains', () => {
  const self = { x: 660, y: 500, dir: 'down' };
  const g = document.createElement('canvas').getContext('2d')!;
  const rest = dogAt(house, house.uid, self, 0);
  expect([rest.x, rest.y]).toEqual([124, 221]);
  drawHouseDog(g, rest, 0);
  const now = house.serverNow();
  const dog = { walk: { uid: 'me', until: now + 5000 }, feed: now, play: 0 };
  house.life.value = { ...house.life.value, dog };
  const mine = dogAt(house, house.uid, self, 10);
  expect(mine).toMatchObject({ x: 644, y: 491, eating: true });
  drawHouseDog(g, mine, 10);
  const near = dogAt(house, house.uid, { ...self, x: 640 }, 140);
  expect(near.stepping).toBe(true);
  expect(near.left).toBe(true);
  drawHouseDog(g, near, 140);
  house.ents.set(4, { uid: 'friend', x: 400, y: 160, dir: 'left' } as never);
  house.life.value = { ...house.life.value, dog: { ...dog, play: now, walk: { uid: 'friend', until: now + 5000 } } };
  const playing = dogAt(house, house.uid, self, 200);
  expect(playing.playing).toBe(true);
  expect(playing.y).toBe(165);
  drawHouseDog(g, playing, 200);
  house.ents.clear();
  expect(dogAt(house, house.uid, self, 300).y).toBe(221);
});

it('renders pet care controls and lets a second gardener tend a planted plot', async () => {
  await show('pet');
  await click('ให้อาหาร');
  expect(house.send).toHaveBeenLastCalledWith({ t: 'life', action: { kind: 'care', act: 'feed' } });
  await click('ชวนเดินเล่น 10 นาที');
  const now = house.serverNow();
  await update({ dog: { feed: now, play: 0, walk: { uid: 'me', until: now + 600000 } } });
  expect(root.textContent).toContain('ความอิ่ม 100%');
  await click('พากลับบ้าน');
  expect(house.send).toHaveBeenLastCalledWith({ t: 'life', action: { kind: 'follow', on: false } });
  await show('garden');
  await click('มะเขือเทศ');
  await click('ปลูกมะเขือเทศ แปลง 2');
  expect(house.send).toHaveBeenLastCalledWith({ t: 'life', action: { kind: 'plant', crop: 'tomato', plot: 1 } });
  // the same on the map: the farm poses
  expect(world.setPose).toHaveBeenLastCalledWith('dig');
  await update({
    plots: [
      { crop: 'corn', drops: 1, ready: now },
      { crop: 'tomato', drops: 2, ready: now },
      { crop: 'carrot', drops: 2, ready: now + 20000 },
    ],
  });
  await click('รดน้ำ แปลง 1');
  expect(house.send).toHaveBeenLastCalledWith({ t: 'life', action: { kind: 'water', plot: 0 } });
  expect(world.setPose).toHaveBeenLastCalledWith('water');
  await click('เก็บเกี่ยว แปลง 2');
  expect(house.send).toHaveBeenLastCalledWith({ t: 'life', action: { kind: 'harvest', plot: 1 } });
  expect(world.setPose).toHaveBeenLastCalledWith('harvest');
});

it('plays a cabinet round: sparks to tap for 20 seconds, and only a better round than the house record is sent', async () => {
  vi.useFakeTimers();
  vi.spyOn(Math, 'random').mockReturnValue(0);
  await show('arcade');
  expect(root.textContent).toContain('ยังไม่มีคะแนนสูงสุดของบ้าน');
  await click('เริ่มเล่น');
  const hole = () => root.querySelectorAll<HTMLButtonElement>('.arcade button')[0]!;
  for (let i = 0; i < 3; i++) {
    await act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(hole().getAttribute('aria-label')).toBe('ประกายไฟ');
    await act(() => {
      hole().dispatchEvent(new Event('pointerdown', { bubbles: true }));
    });
    expect(hole().getAttribute('aria-label')).toBe('ช่องว่าง');
  }
  await act(() => {
    vi.advanceTimersByTime(20_000);
  });
  expect(root.textContent).toContain('ได้ 3 คะแนน');
  expect(house.send).toHaveBeenLastCalledWith({ t: 'life', action: { kind: 'arcade', score: 3 } });
  // against a record of 5 the next round of 3 is not sent
  await update({ arcade: { score: 5, uid: 'me', at: 1 } });
  (house.send as ReturnType<typeof vi.fn>).mockClear();
  await click('เล่นอีกครั้ง');
  await act(() => {
    vi.advanceTimersByTime(21_000);
  });
  expect(house.send).not.toHaveBeenCalled();
  expect(root.textContent).toContain('คะแนนสูงสุดของบ้าน 5');
});

it('makes shared conditions visible, permits a local opt-out, and never replays an old event', async () => {
  await show('weather');
  expect(root.querySelector('.life-scene')).toBeNull();
  await click('ลมพัด');
  expect(house.send).toHaveBeenLastCalledWith({ t: 'life', action: { kind: 'weather', weather: 'wind' } });
  await update({ weather: 'wind' });
  expect(root.querySelector('.ls-air')).not.toBeNull();
  await act(() => root.querySelector('input')!.click());
  expect(root.querySelector('.life-scene')).toBeNull();
  await act(() => root.querySelector('input')!.click());
  await show('festival');
  await click('สงกรานต์');
  expect(house.send).toHaveBeenLastCalledWith({ t: 'life', action: { kind: 'festival', festival: 'songkran' } });
  await update({ festival: 'songkran', party: { count: 3, at: house.serverNow() - 10000 } });
  expect(root.querySelector('.ls-garland')).not.toBeNull();
  expect(root.querySelector('.ls-action')).toBeNull();
  await click('สาดน้ำ');
  expect(house.send).toHaveBeenLastCalledWith({ t: 'life', action: { kind: 'celebrate', festival: 'songkran' } });
  await update({ party: { count: 4, at: house.serverNow() } });
  expect(root.querySelectorAll('.ls-action i')).toHaveLength(16);
  await act(() => {
    house.role.value = 'member';
  });
  expect(root.textContent).toContain('คนที่มีสิทธิ์แต่งบ้านเลือกเทศกาลได้');
  await show('weather');
  expect(root.textContent).toContain('คนที่มีสิทธิ์แต่งบ้านเปลี่ยนสภาพอากาศได้');
});

it('only starts audio locally with consent, swaps soundscapes, and closes the old contexts', async () => {
  const stopped = vi.fn().mockResolvedValue(undefined);
  const start = vi.fn();
  class Context {
    sampleRate = 64;
    close = stopped;
    resume = vi.fn().mockResolvedValue(undefined);
    suspend = vi.fn().mockResolvedValue(undefined);
    createBuffer() {
      return { getChannelData: () => new Float32Array(32) };
    }
    createBiquadFilter() {
      return { connect: (n: unknown) => n, frequency: {}, gain: {}, start };
    }
    createGain = this.createBiquadFilter;
    createOscillator = this.createBiquadFilter;
    createBufferSource = this.createBiquadFilter;
    createWaveShaper = this.createBiquadFilter;
  }
  vi.stubGlobal('AudioContext', Context);
  await show('weather');
  await update({ weather: 'storm' });
  expect(start).not.toHaveBeenCalled();
  await act(() => root.querySelectorAll('input')[1]!.click());
  expect(start).toHaveBeenCalledTimes(3);
  await update({ weather: 'wind' });
  expect(stopped).toHaveBeenCalledTimes(1);
  await update({ weather: 'clear' });
  expect(stopped).toHaveBeenCalledTimes(2);
  const stop = ambience('rain');
  stop();
  expect(stopped).toHaveBeenCalledTimes(3);
});

it('uses the same appliance shortcut on the map or the menu, with a functional fridge, bed, video and music controls', async () => {
  expect(openAppliance(house, 'bed-sky')).toBe(false);
  expect(openAppliance(house, 'fridge-blue')).toBe(false);
  await show('furniture');
  await act(() => {
    expect(openAppliance(house, 'fridge-white')).toBe(true);
  });
  expect(open).toHaveBeenCalledWith('furniture');
  await click('เปิดตู้เย็น');
  expect(btn('หยิบแครอตกิน').disabled).toBe(true);
  await update({ produce: { carrot: 1, corn: 0, tomato: 0 } });
  await click('หยิบแครอตกิน');
  expect(house.send).toHaveBeenLastCalledWith({ t: 'life', action: { kind: 'snack', crop: 'carrot' } });
  expect(world.hold).toHaveBeenLastCalledWith('carrot');
  await act(() => {
    openAppliance(house, 'boombox');
  });
  await click('เปิดคิวเพลง');
  expect(music.panelOpen.value).toBe(true);
  expect(music.listen).not.toHaveBeenCalled();
  await act(() => {
    openAppliance(house, 'wall-tv-big');
  });
  await click('ดูวิดีโอพร้อมเพื่อน');
  expect(music.listen).toHaveBeenCalledWith(true);
  await click('เตียงนอน');
  await click('งีบตรงนี้');
  expect(world.setPose).toHaveBeenCalledWith('sleep');
  vi.useFakeTimers();
  await act(() => {
    openAppliance(house, 'coffee-machine');
  });
  await click('ชงกาแฟ');
  await act(() => {
    vi.advanceTimersByTime(3100);
  });
  await click('ถือแก้วกาแฟเดิน');
  expect(world.say).toHaveBeenCalled();
  expect(world.hold).toHaveBeenLastCalledWith('coffee');
  await act(() => render(null, root));
  expect(lifeControls(house).open).toBeNull();
});

it('saves, changes and removes a profile look through the private closet', async () => {
  const look = { ...DEFAULT_LOOK, shirt: 5 };
  const save = vi.spyOn(api, 'saveMe').mockResolvedValue({ uid: 'me', name: 'ฉัน', look });
  const wake = vi.spyOn(house, 'wake').mockImplementation(() => {});
  await show('wardrobe');
  await click('บันทึกชุดทำงาน');
  expect(house.send).toHaveBeenLastCalledWith({
    t: 'life',
    action: { kind: 'outfit', slot: 'work', look: DEFAULT_LOOK },
  });
  await update({ outfits: { work: look } });
  await click('สวมชุดทำงาน');
  expect(save).toHaveBeenCalledWith('ฉัน', look);
  expect(wake).toHaveBeenCalled();
  expect(me.value?.look).toEqual(look);
  await click('ลบชุดทำงาน');
  expect(house.send).toHaveBeenLastCalledWith({ t: 'life', action: { kind: 'outfit', slot: 'work', look: null } });
});
