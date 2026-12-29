import { signal } from '@preact/signals';
import { DEFAULT_LOOK, type PeerInfo } from '@tangwong/protocol';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HouseSession } from '../src/lib/house';
import { LocalMedia } from '../src/lib/media';
import { Mesh } from '../src/lib/rtc';
import { me, toasts } from '../src/lib/store';
import { CallOverlay, CamStage, camPick, ScreenStage } from '../src/ui/Call';
import { FxBadge } from '../src/ui/FxBadge';
import { VoicePop } from '../src/ui/Voice';
import type { World } from '../src/world/engine';

const root = document.createElement('div');
const named = (name: string) => root.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!;
const button = (text: string) => [...root.querySelectorAll('button')].find((b) => b.textContent?.includes(text))!;
const toggle = (text: string) =>
  [...root.querySelectorAll('label')]
    .find((l) => (l.querySelector('b')?.textContent ?? l.textContent) === text)
    ?.querySelector('input');
const click = (el: HTMLElement) =>
  act(async () => {
    el.click();
  });
const getUserMedia = vi.fn();
const enumerateDevices = vi.fn();

let house: HouseSession;
let media: LocalMedia;
let mesh: Mesh;

function stream() {
  const track = Object.assign(new EventTarget(), { readyState: 'live', getSettings: () => ({}), stop: vi.fn() });
  return Object.assign(new MediaStream(), { getVideoTracks: () => [track] });
}

beforeEach(() => {
  localStorage.clear();
  document.body.append(root);
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { enumerateDevices: enumerateDevices.mockResolvedValue([]), getUserMedia },
  });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockRejectedValue(new DOMException('autoplay blocked'));
  me.value = { uid: 'alice', name: 'อลิส', look: DEFAULT_LOOK };
  house = new HouseSession('test', 'alice');
  house.sid.value = 1;
  media = new LocalMedia();
  mesh = new Mesh(house, media);
});
afterEach(async () => {
  house.roster.value = [];
  await act(() => render(null, root));
  root.remove();
  mesh.closeAll();
  media.stopAll();
  house.close();
  camPick.value = null;
  toasts.value = [];
  me.value = undefined;
  Reflect.deleteProperty(navigator, 'mediaDevices');
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.useRealTimers();
  localStorage.clear();
});

it('labels devices before permission and saves voice, camera, data and map choices without opening captures', async () => {
  enumerateDevices.mockResolvedValue([
    { kind: 'audioinput', deviceId: 'mic', label: '' },
    { kind: 'videoinput', deviceId: 'cam', label: 'Front' },
    { kind: 'audiooutput', deviceId: 'out', label: 'speaker' },
  ]);
  const world = {
    powerSave: signal(false),
    setPowerSave: vi.fn(),
    pushState: vi.fn(),
    radius: 112,
  } as unknown as World;
  const onClose = vi.fn();
  await act(() => render(h(VoicePop, { media, world, anchor: '50%', onClose }), root));
  await act(() => Promise.resolve());
  expect(root.querySelector('[role=dialog]')?.getAttribute('aria-label')).toBe('ตั้งค่าเสียงและกล้อง');
  const selects = [...root.querySelectorAll('label select')];
  expect([...root.querySelectorAll('option')].map((o) => o.textContent)).toEqual([
    'ค่าเริ่มต้นของเครื่อง',
    'ไมค์ 1',
    'ค่าเริ่มต้นของเครื่อง',
    'Front',
  ]);
  for (const el of selects) {
    const select = el as HTMLSelectElement;
    select.selectedIndex = 1;
    await act(() => {
      select.dispatchEvent(new Event('change'));
    });
  }
  expect([media.micDevice.value, media.camDevice.value]).toEqual(['mic', 'cam']);
  await click([...root.querySelectorAll('.nsset button')].find((b) => b.textContent === 'ปิด') as HTMLElement);
  for (const s of ['กด Space ค้างเพื่อพูด', 'ประหยัดเน็ตกล้องและแชร์จอ', 'ประหยัดแบตเตอรี่แผนที่']) await click(toggle(s)!);
  expect([media.noiseLevel.value, media.pushToTalk.value, media.saveData.value]).toEqual(['off', true, true]);
  expect(world.setPowerSave).toHaveBeenCalledWith(true);
  await click(button('สองคน'));
  expect(button('สองคน').getAttribute('aria-pressed')).toBe('true');
  expect(button('กลาง').getAttribute('aria-pressed')).toBe('false');
  expect(world.radius).toBe(40);
  expect(world.pushState).toHaveBeenCalledOnce();
  expect(localStorage.getItem('tw-ring')).toBe('40');
  await click(button('ปิด'));
  expect(onClose).toHaveBeenCalledOnce();
  expect(getUserMedia).not.toHaveBeenCalled();
});

it('keeps settings usable when device enumeration fails and requires a mic before monitoring', async () => {
  enumerateDevices.mockRejectedValueOnce(new DOMException('denied'));
  await act(() => render(h(VoicePop, { media, world: null, anchor: null, onClose: vi.fn() }), root));
  await act(() => Promise.resolve());
  expect(root.querySelectorAll('option')).toHaveLength(2);
  expect(toggle('ประหยัดแบตเตอรี่แผนที่')).toBeUndefined();
  await click(button('ลองฟังเสียงตัวเอง'));
  expect(media.monitor.value).toBe(false);
  expect(toasts.value.at(-1)?.text).toContain('เปิดไมค์ก่อน');
  await click(button('หุ่นยนต์'));
  expect(button('หุ่นยนต์').getAttribute('aria-pressed')).toBe('true');
  expect(
    [...root.querySelectorAll('.fxset:not(.nsset) button')]
      .find((b) => b.textContent?.includes('ปกติ'))
      ?.getAttribute('aria-pressed'),
  ).toBe('false');
  await act(() => render(h(FxBadge, { fx: media.fx.value }), root));
  expect(root.textContent).toContain('หุ่นยนต์');
});

// All stage tests use real HouseSession and Mesh signals, without connecting a socket.
function participant(sid: number, name: string, call = true) {
  return { sid, uid: String(sid), name, look: DEFAULT_LOOK, call, cam: true, share: true } as PeerInfo;
}

it('shows only call participants and keeps mic/camera buttons truthful after denied permission or autoplay', async () => {
  house.roster.value = [participant(2, 'ต้น'), participant(3, 'นอกคอล', false)];
  mesh.remote.value.set(2, { connected: false, cam: stream(), screen: null });
  const onLeave = vi.fn();
  const onMin = vi.fn();
  await act(() => render(h(CallOverlay, { house, media, mesh, onLeave, onMin }), root));
  expect(root.textContent).toContain('2 คนในคอล');
  expect(root.textContent).toContain('ต้น · กำลังต่อ');
  expect(root.textContent).not.toContain('นอกคอล');
  for (const label of ['ไมค์', 'กล้อง']) {
    getUserMedia.mockRejectedValueOnce(new DOMException('denied', 'NotAllowedError'));
    await click(named(label));
    expect(named(label).getAttribute('aria-pressed')).toBe('false');
    expect(toasts.value.at(-1)?.text).toContain('ไม่อนุญาต');
  }
  const cam = stream();
  getUserMedia.mockResolvedValueOnce(cam);
  await click(named('กล้อง'));
  expect(named('กล้อง').getAttribute('aria-pressed')).toBe('true');
  expect(root.querySelector<HTMLVideoElement>('video.mirror')?.srcObject).toBe(cam);
  await click(named('กล้อง'));
  expect(cam.getVideoTracks()[0]!.stop).toHaveBeenCalledOnce();
  expect(root.querySelector('video.mirror')).toBeNull();
  await click(named('ย่อคอล'));
  await click(named('ออกจากคอล'));
  expect(onMin).toHaveBeenCalledOnce();
  expect(onLeave).toHaveBeenCalledOnce();
});

it('filters camera feeds by proximity, follows map picks and exits the fullscreen grid when everyone leaves', async () => {
  house.roster.value = [participant(1, 'ฉัน'), participant(2, 'ต้น'), participant(3, 'ฟ้า'), participant(4, 'ไกล')];
  for (const sid of [1, 2, 3, 4]) mesh.remote.value.set(sid, { connected: true, cam: stream(), screen: null });
  const show = (near: number[]) => act(() => render(h(CamStage, { house, mesh, near, media }), root));
  await show([1, 2, 3]);
  expect(root.textContent).not.toContain('ไกล');
  expect(root.textContent).not.toContain('ฉัน');
  await click(named('ดูกล้องของ ฟ้า'));
  expect(named('ดูกล้องของ ฟ้า').getAttribute('aria-pressed')).toBe('true');
  await click(named('ขยาย'));
  expect(named('ย่อ')).toBeTruthy();
  await click(named('ซ่อนกล่องกล้อง'));
  expect(root.querySelector('video')).toBeNull();
  await act(() => {
    camPick.value = { sid: 2, n: 1 };
  });
  expect(root.querySelector('section')?.getAttribute('aria-label')).toBe('กล้องของ ต้น');
  await click(named('เต็มจอ'));
  expect([...root.querySelectorAll('figcaption')].map((f) => f.textContent)).toEqual(['ต้น', 'ฟ้า']);
  await show([]);
  expect(root.querySelector('section')).toBeNull();
  await show([3]);
  expect(root.querySelectorAll('video')).toHaveLength(1);
  expect(named('ขยาย')).toBeTruthy();
});

it('fits the camera box to the web area and back without touching the other sizes', async () => {
  house.roster.value = [participant(1, 'ฉัน'), participant(2, 'ต้น')];
  for (const sid of [1, 2]) mesh.remote.value.set(sid, { connected: true, cam: stream(), screen: null });
  await act(() => render(h(CamStage, { house, mesh, near: [1, 2], media }), root));
  const box = () => root.querySelector('section')!;
  await click(button('พอดีเว็บ'));
  expect(box().classList.contains('fit')).toBe(true);
  expect(button('พอดีเว็บ').getAttribute('aria-pressed')).toBe('true');
  await click(button('พอดีเว็บ'));
  expect(box().classList.contains('fit')).toBe(false);
  await click(named('ขยาย'));
  expect(box().classList.contains('big')).toBe(true);
  await click(button('พอดีเว็บ'));
  expect(box().classList.contains('fit')).toBe(true);
  expect(box().classList.contains('big')).toBe(false);
  await click(named('ย่อ'));
  expect(box().classList.contains('fit')).toBe(false);
  expect(box().classList.contains('big')).toBe(false);
  await click(button('พอดีเว็บ'));
  await click(named('เต็มจอ'));
  expect(box().classList.contains('fs')).toBe(true);
});

it('distinguishes hiding the preview from turning off our camera', async () => {
  const own = stream();
  getUserMedia.mockResolvedValueOnce(own);
  await media.setCam(true);
  await act(() => render(h(CamStage, { house, mesh, near: [], media }), root));
  expect(root.textContent).toContain('เปิดอยู่');
  expect(root.textContent).not.toContain('มีแต่คุณเห็น');
  expect(named('ปิดกล้อง')).toBeNull();
  await click(named('ซ่อนกล่องกล้อง'));
  expect(root.querySelector('video')).toBeNull();
  expect(toasts.value.at(-1)?.text).toContain('กล้องของคุณยังเปิดอยู่');
  expect(media.cam.value).toBe(true);
  expect(own.getVideoTracks()[0]!.stop).not.toHaveBeenCalled();
});

it('shows our own camera as a tile like the others in the grid and as a thumbnail in the row', async () => {
  house.roster.value = [participant(1, 'ฉัน'), participant(2, 'ต้น')];
  mesh.remote.value.set(2, { connected: true, cam: stream(), screen: null });
  const own = stream();
  media.cam.value = true;
  media.camStream.value = own;
  await act(() => render(h(CamStage, { house, mesh, near: [1, 2], media }), root));
  // the row appears with one other person because we are in it too
  expect(named('ดูกล้องของคุณ')).toBeTruthy();
  await click(named('ดูกล้องของคุณ'));
  expect(root.querySelector('section')?.getAttribute('aria-label')).toBe('กล้องของคุณ');
  expect(root.querySelector<HTMLVideoElement>('.cammain video.mirror')?.srcObject).toBe(own);
  await click(named('เต็มจอ'));
  const caps = [...root.querySelectorAll('figcaption')].map((f) => f.textContent);
  expect(caps).toEqual(['ต้น', 'คุณ']);
  expect(root.querySelectorAll('.camgrid video')).toHaveLength(2);
});

it('only previews the local screen outside a call and releases drawing listeners on hide', async () => {
  media.share.value = true;
  media.screenStream.value = stream();
  const show = (coveredByOverlay: boolean) =>
    act(() => render(h(ScreenStage, { house, mesh, media, near: [], coveredByOverlay }), root));
  await show(true);
  expect(root.querySelector('video')).toBeNull();
  await show(false);
  await act(() => vi.dynamicImportSettled());
  expect(root.querySelector('video')?.srcObject).toBe(media.screenStream.value);
  expect(named('เต็มจอ')).toBeNull();
  expect(house.penSubs.size).toBe(1);
  const send = vi.spyOn(house, 'send');
  await click(toggle('ให้คนอื่นวาดได้')!);
  expect(send).toHaveBeenCalledWith({ t: 'pen.cfg', open: false });
  await show(true);
  expect(house.penSubs.size).toBe(0);
});

async function remoteShare(before?: (h: typeof house) => void) {
  house.roster.value = [participant(2, 'ต้น')];
  before?.(house);
  mesh.remote.value.set(2, { connected: true, cam: null, screen: stream() });
  await act(() => render(h(ScreenStage, { house, mesh, media, near: [2], coveredByOverlay: false }), root));
  await act(() => vi.dynamicImportSettled());
  expect(named('วาดบนจอ').disabled).toBe(true);
  const video = root.querySelector('video')!;
  Object.defineProperties(video, { videoWidth: { value: 1600 }, videoHeight: { value: 900 } });
  vi.spyOn(video, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 400));
  await act(() => {
    video.dispatchEvent(new Event('loadedmetadata'));
  });
  const canvas = root.querySelector('canvas')!;
  expect(canvas.style.height).toBe('225px');
  vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 225));
  canvas.setPointerCapture = vi.fn();
  await click(named('วาดบนจอ'));
  expect(named('วาดบนจอ').getAttribute('aria-pressed')).toBe('true');
  const point = (name: string, clientX: number, clientY: number) =>
    canvas.dispatchEvent(new PointerEvent(name, { pointerId: 1, clientX, clientY, bubbles: true }));
  return { canvas, point, send: vi.spyOn(house, 'send') };
}

it('stops the 30 Hz outgoing stroke timer even if a screen vanishes mid-stroke', async () => {
  vi.useFakeTimers();
  const { point, send } = await remoteShare();
  point('pointerdown', 200, 0);
  expect(send).toHaveBeenCalledWith(expect.objectContaining({ t: 'pen', c: [5000, 0] }));
  point('pointermove', 400, 225);
  house.roster.value = [];
  await act(() => render(null, root));
  vi.advanceTimersByTime(100);
  expect(send).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('discards pending points on revoked drawing permission, then starts a fresh stroke after a new grant', async () => {
  vi.useFakeTimers();
  const { point, send } = await remoteShare();
  point('pointerdown', 0, 0);
  point('pointermove', 20, 50);
  await act(() => {
    house.penClosed.value = new Set([2]);
  });
  await act(() => {
    vi.advanceTimersByTime(100);
  });
  expect(send).toHaveBeenCalledOnce();
  expect(named('วาดบนจอ').disabled).toBe(true);
  expect(named('วาดบนจอ').getAttribute('aria-pressed')).toBe('false');
  await act(() => {
    house.penClosed.value = new Set();
  });
  const first = (send.mock.calls[0]![0] as { id: number }).id;
  await click(named('วาดบนจอ'));
  point('pointerdown', 200, 0);
  point('pointermove', 450, 300);
  point('pointerup', 450, 300);
  expect(send).toHaveBeenCalledTimes(3);
  expect(send).toHaveBeenLastCalledWith(
    expect.objectContaining({ t: 'pen', at: 2, id: first + 1, c: [10000, 10000], end: true }),
  );
});

it('sends coalesced pointer updates at intervals and stops sending after a clear or cancellation', async () => {
  vi.useFakeTimers();
  const { point, send } = await remoteShare();
  await click(button('เส้นชั่วคราว'));
  await click(named('สี 3'));
  point('pointerdown', 0, 0);
  for (const x of [80, 80, 300]) point('pointermove', x, 0);
  expect(send).toHaveBeenCalledOnce();
  await act(() => {
    vi.advanceTimersByTime(40);
  });
  expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ c: [2000, 0, 7500, 0], keep: true, col: 2 }));
  point('pointercancel', 300, 0);
  expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ end: true, c: [7500, 0] }));
  point('pointerdown', 20, 30);
  point('pointermove', 40, 50);
  await click(button('ลบทั้งหมด'));
  await act(() => {
    vi.advanceTimersByTime(100);
  });
  expect(send).toHaveBeenLastCalledWith({ t: 'pen.clear', at: 2 });
});

it('shows remote annotations only on the intended screen and never draws ink already embedded in video', async () => {
  vi.useFakeTimers();
  const { canvas } = await remoteShare();
  const stroke = { kind: 'stroke', sid: 3, at: 2, id: 71, c: [2, 3, 5, 6], end: true, keep: false } as const;
  const notify = [...house.penSubs][0]!;
  await act(() => notify({ ...stroke, at: 4, c: [...stroke.c] }));
  expect(canvas.dataset.seen).toBe('0');
  await act(() => notify({ ...stroke, c: [...stroke.c] }));
  expect(canvas.dataset.strokes).toBe('1');
  await act(() => {
    vi.advanceTimersByTime(2600);
  });
  expect(canvas.dataset.strokes).toBe('0');
  house.penFull.value = new Set([2]);
  await act(() => notify({ ...stroke, id: 72, c: [...stroke.c] }));
  expect(canvas.dataset.seen).toBe('2');
  expect(canvas.dataset.strokes).toBe('0');
});

it('sends a line that stays, keeps it on the picture, and erases it on request', async () => {
  vi.useFakeTimers();
  const { canvas, point, send } = await remoteShare();
  await click(button('เส้นถาวร'));
  point('pointerdown', 0, 0);
  point('pointermove', 80, 0);
  point('pointerup', 80, 0);
  expect(send.mock.calls.at(-1)![0]).toMatchObject({ t: 'pen', keep: true, stay: true, end: true });
  const notify = [...house.penSubs][0]!;
  await act(() => notify({ kind: 'stroke', sid: 3, at: 2, id: 9, c: [1, 1, 2, 2], end: true, keep: true, stay: true }));
  await act(() => {
    vi.advanceTimersByTime(60_000);
  });
  expect(canvas.dataset.strokes).toBe('2');
  await click(button('ลบทั้งหมด'));
  // only my own line goes
  expect(canvas.dataset.strokes).toBe('1');
  expect(send).toHaveBeenLastCalledWith({ t: 'pen.clear', at: 2 });
});

it('fades a pen line by itself after about ten seconds', async () => {
  vi.useFakeTimers();
  const { canvas } = await remoteShare();
  const notify = [...house.penSubs][0]!;
  await act(() => notify({ kind: 'stroke', sid: 3, at: 2, id: 1, c: [1, 1, 2, 2], end: true, keep: true }));
  await act(() => {
    vi.advanceTimersByTime(9000);
  });
  expect(canvas.dataset.strokes).toBe('1');
  await act(() => {
    vi.advanceTimersByTime(1200);
  });
  expect(canvas.dataset.strokes).toBe('0');
});

it('brings back the lines that stay when the view is opened', async () => {
  const { canvas } = await remoteShare((house) => {
    house.penKept.set(2, [{ sid: 3, id: 4, c: [1, 1, 2, 2], ended: true, stay: true }]);
  });
  expect(canvas.dataset.strokes).toBe('1');
});

it('drops other people’s lines that stay when drawing is closed, and keeps the sharer’s', async () => {
  const { canvas } = await remoteShare((h) => {
    h.penKept.set(2, [
      { sid: 2, id: 1, c: [1, 1, 2, 2], ended: true, stay: true },
      { sid: 3, id: 1, c: [1, 1, 2, 2], ended: true, stay: true },
    ]);
  });
  expect(canvas.dataset.strokes).toBe('2');
  await act(() => {
    house.penClosed.value = new Set([2]);
  });
  expect(canvas.dataset.strokes).toBe('1');
  // taking my own ink back stays possible
  expect(button('ลบทั้งหมด').disabled).toBe(false);
});

it('lets the person sharing erase everyone’s lines', async () => {
  media.share.value = true;
  media.screenStream.value = stream();
  house.penKept.set(1, [{ sid: 3, id: 1, c: [1, 1, 2, 2], ended: true, stay: true }]);
  await act(() => render(h(ScreenStage, { house, mesh, media, near: [], coveredByOverlay: false }), root));
  await act(() => vi.dynamicImportSettled());
  const send = vi.spyOn(house, 'send');
  await click(button('ลบทั้งหมด'));
  expect(send).toHaveBeenCalledWith({ t: 'pen.clear', at: 1, all: true });
  expect(root.querySelector('canvas')!.dataset.strokes).toBe('0');
});

it('erases only what the eraser is dragged over, and only my own lines on someone else’s share', async () => {
  vi.useFakeTimers();
  const { canvas, point, send } = await remoteShare((h) => {
    // a long line of mine and one of another viewer's, across the same spot
    h.penKept.set(2, [
      { sid: 1, id: 1, c: [1000, 5000, 9000, 5000], ended: true, stay: true },
      { sid: 3, id: 1, c: [1000, 5000, 9000, 5000], ended: true, stay: true },
    ]);
  });
  await click(button('ยางลบ'));
  await act(() => {
    point('pointerdown', 200, 0);
    point('pointermove', 200, 225);
    point('pointerup', 200, 225);
  });
  // mine is now two pieces, theirs is whole
  expect(canvas.dataset.strokes).toBe('3');
  expect(send).toHaveBeenLastCalledWith(
    expect.objectContaining({ t: 'pen.erase', at: 2, c: [5000, 0, 5000, 0, 5000, 10000] }),
  );
});

it('applies another person’s eraser, the sharer’s to everyone', async () => {
  const { canvas } = await remoteShare((h) => {
    h.penKept.set(2, [{ sid: 3, id: 1, c: [1000, 5000, 9000, 5000], ended: true, stay: true }]);
  });
  const notify = [...house.penSubs][0]!;
  const rub = (sid: number) => ({ kind: 'erase' as const, sid, at: 2, c: [5000, 0, 5000, 10000], rx: 300, ry: 500 });
  await act(() => notify(rub(4)));
  expect(canvas.dataset.strokes).toBe('1');
  await act(() => notify(rub(2)));
  expect(canvas.dataset.strokes).toBe('2');
});
