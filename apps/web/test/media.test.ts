import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalMedia, mediaDuration, mediaKinds } from '../src/lib/media';
import { toasts } from '../src/lib/store';

/*
 * The local microphone, camera and screen against a stand-in browser: getUserMedia / getDisplayMedia give fake
 * streams, and an AudioContext whose analyser reports whatever sample the test sets (for the level meter).
 */

class FakeTrack extends EventTarget {
  readonly applyConstraints = vi.fn(async (_constraints: MediaTrackConstraints) => {});
  enabled = true;
  readyState: 'live' | 'ended' = 'live';
  contentHint = '';
  constructor(readonly kind: 'audio' | 'video') {
    super();
  }
  stop() {
    this.readyState = 'ended';
  }
}
class FakeStream {
  constructor(readonly tracks: FakeTrack[]) {}
  getAudioTracks() {
    return this.tracks.filter((t) => t.kind === 'audio');
  }
  getVideoTracks() {
    return this.tracks.filter((t) => t.kind === 'video');
  }
}
/** The analyser reads this sample (128 is silence). */
let sample = 128;
class FakeCtx {
  static all: FakeCtx[] = [];
  closed = false;
  constructor() {
    FakeCtx.all.push(this);
  }
  createAnalyser() {
    return { fftSize: 0, getByteTimeDomainData: (b: Uint8Array) => b.fill(sample) };
  }
  createMediaStreamSource() {
    return { connect() {}, disconnect() {} };
  }
  async resume() {}
  async close() {
    this.closed = true;
  }
}

const denied = (name: string) => new DOMException('no', name);

function devices() {
  const asked: MediaStreamConstraints[] = [];
  const opened: FakeTrack[] = [];
  const open = (kind: 'audio' | 'video') => {
    const t = new FakeTrack(kind);
    opened.push(t);
    return new FakeStream([t]);
  };
  const getUserMedia = vi.fn(async (c: MediaStreamConstraints) => {
    asked.push(c);
    return open(c.audio ? 'audio' : 'video');
  });
  const getDisplayMedia = vi.fn(async (c: MediaStreamConstraints) => {
    asked.push(c);
    return open('video');
  });
  const enumerateDevices = vi.fn(async () => [{ kind: 'audioinput', deviceId: 'm1', label: 'Mic' }]);
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia, getDisplayMedia, enumerateDevices },
  });
  return { asked, opened, getUserMedia, getDisplayMedia, enumerateDevices };
}

const texts = () => toasts.value.map((t) => t.text);

beforeEach(() => {
  localStorage.clear();
  toasts.value = [];
  sample = 128;
  FakeCtx.all = [];
  vi.stubGlobal('AudioContext', FakeCtx);
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete (navigator as unknown as Record<string, unknown>).mediaDevices;
  Reflect.deleteProperty(navigator, 'connection');
});

describe('LocalMedia: the microphone', () => {
  it('needs getUserMedia (a page over plain http has none)', async () => {
    const m = new LocalMedia();
    expect(m.supported).toBe(false);
    await m.setMic(true);
    expect(m.mic.value).toBe(false);
    expect(texts()).toEqual(['ใช้ไมค์ไม่ได้ ลองเปิดเว็บผ่าน HTTPS']);
  });

  it('opens the chosen device with echo cancellation and the noise setting', async () => {
    const d = devices();
    localStorage.setItem('tw-mic', '"mic-2"');
    localStorage.setItem('tw-ns', 'false');
    const m = new LocalMedia();
    await m.setMic(true);
    expect(d.asked[0]).toEqual({
      audio: { deviceId: { exact: 'mic-2' }, echoCancellation: true, noiseSuppression: false, autoGainControl: true },
    });
    expect(m.mic.value).toBe(true);
    expect(m.rawTrack).toBe(d.opened[0]);
  });

  it('explains in Thai why the microphone did not open', async () => {
    const d = devices();
    const m = new LocalMedia();
    for (const name of ['NotAllowedError', 'NotFoundError', 'OverconstrainedError', 'NotReadableError', 'AbortError']) {
      d.getUserMedia.mockRejectedValueOnce(denied(name));
      await m.setMic(true);
    }
    d.getUserMedia.mockRejectedValueOnce(new Error('weird'));
    await m.setMic(true);
    expect(m.mic.value).toBe(false);
    // the same words show once (the last two are both "could not open"), so all four different ones are still there
    expect(texts()).toEqual([
      'เบราว์เซอร์ไม่อนุญาตให้ใช้ไมค์ ตรวจสิทธิ์ในการตั้งค่าเว็บไซต์',
      'ไม่พบไมค์ในเครื่องนี้',
      'ไมค์ถูกแอปอื่นใช้อยู่',
      'เปิดไมค์ไม่สำเร็จ',
    ]);
    expect(d.getUserMedia).toHaveBeenCalledTimes(6);
  });

  it('says how to allow the microphone when the browser blocks it', async () => {
    const d = devices();
    d.getUserMedia.mockRejectedValueOnce(denied('NotAllowedError'));
    await new LocalMedia().setMic(true);
    expect(texts()).toEqual(['เบราว์เซอร์ไม่อนุญาตให้ใช้ไมค์ ตรวจสิทธิ์ในการตั้งค่าเว็บไซต์']);
  });

  it('a mute clicked while the capture is still opening wins', async () => {
    devices();
    const m = new LocalMedia();
    const opening = m.setMic(true);
    const again = m.setMic(false);
    expect(m.mic.value).toBe(false);
    await Promise.all([opening, again]);
    expect(m.mic.value).toBe(false);
    expect(m.rawTrack?.enabled).toBe(false);
  });

  it('mutes without letting go of the capture, and unmutes the same track', async () => {
    const d = devices();
    const m = new LocalMedia();
    const swaps = vi.fn();
    m.onTracks = swaps;
    await m.setMic(true);
    await m.setMic(false);
    expect(m.rawTrack?.enabled).toBe(false);
    expect(m.rawTrack?.readyState).toBe('live');
    await m.setMic(true);
    expect(d.getUserMedia).toHaveBeenCalledOnce();
    expect(m.rawTrack?.enabled).toBe(true);
    expect(swaps).toHaveBeenCalledTimes(3);
  });

  it('opens the microphone again when the system took it away while the page was hidden', async () => {
    const d = devices();
    const m = new LocalMedia();
    await m.refreshMic();
    expect(d.getUserMedia).not.toHaveBeenCalled();
    await m.setMic(true);
    await m.refreshMic();
    expect(d.getUserMedia).toHaveBeenCalledOnce();
    d.opened[0]!.stop();
    await m.refreshMic();
    expect(d.getUserMedia).toHaveBeenCalledTimes(2);
    expect(m.rawTrack).toBe(d.opened[1]);
    expect(m.mic.value).toBe(true);
  });

  it('a new device or noise setting opens a fresh capture while on, and lets go of a muted one', async () => {
    const d = devices();
    const m = new LocalMedia();
    await m.setMic(true);
    await m.chooseMic('mic-9');
    expect(localStorage.getItem('tw-mic')).toBe('"mic-9"');
    expect(d.asked[1]).toMatchObject({ audio: { deviceId: { exact: 'mic-9' } } });
    expect(d.opened[0]!.readyState).toBe('ended');
    await m.setNoiseLevel('off');
    expect(localStorage.getItem('tw-ns')).toBe('false');
    expect(localStorage.getItem('tw-ns-level')).toBe('"off"');
    expect(d.asked[2]).toMatchObject({ audio: { noiseSuppression: false } });

    await m.setMic(false);
    await m.setNoiseLevel('normal');
    expect(m.rawTrack).toBeNull();
    expect(d.opened[2]!.readyState).toBe('ended');
    // nothing open at all: only the setting changes
    await m.chooseMic('mic-1');
    expect(d.getUserMedia).toHaveBeenCalledTimes(3);
  });

  it('meters the level a few times a second, and reads silence while muted', async () => {
    devices();
    const m = new LocalMedia();
    await m.setMic(true);
    sample = 128 + 32;
    vi.advanceTimersByTime(120);
    expect(m.level.value).toBe(0.5);
    sample = 0;
    vi.advanceTimersByTime(120);
    expect(m.level.value).toBe(1);
    await m.setMic(false);
    expect(m.level.value).toBe(0);
    vi.advanceTimersByTime(120);
    expect(m.level.value).toBe(0);
    m.releaseMic();
    sample = 200;
    vi.advanceTimersByTime(500);
    expect(m.level.value).toBe(0);
  });

  it('says "loud" only when a voice starts or stops, however the level moves meanwhile', async () => {
    devices();
    const m = new LocalMedia();
    await m.setMic(true);
    let told = 0;
    const stop = m.loud.subscribe(() => told++);
    expect(m.loud.value).toBe(false);
    expect(told).toBe(1); // (subscribing tells the value once)
    // quiet room noise, under the line: nothing to tell
    for (const s of [128 + 2, 128 + 4, 128 + 3]) {
      sample = s;
      vi.advanceTimersByTime(120);
    }
    expect(m.loud.value).toBe(false);
    expect(told).toBe(1);
    // a voice, its level different at every look: told once
    for (const s of [128 + 20, 128 + 40, 128 + 9, 128 + 60]) {
      sample = s;
      vi.advanceTimersByTime(120);
      expect(m.loud.value).toBe(true);
    }
    expect(told).toBe(2);
    sample = 128;
    vi.advanceTimersByTime(120);
    expect(m.loud.value).toBe(false);
    expect(told).toBe(3);
    stop();
  });

  it('remembers push-to-talk', () => {
    new LocalMedia().setPushToTalk(true);
    expect(new LocalMedia().pushToTalk.value).toBe(true);
  });
});

describe('LocalMedia: camera and screen', () => {
  it('opens a small, slow camera on the chosen device and stops it when off', async () => {
    const d = devices();
    const m = new LocalMedia();
    const swaps = vi.fn();
    m.onTracks = swaps;
    await m.chooseCam('cam-1');
    expect(d.getUserMedia).not.toHaveBeenCalled();
    await m.setCam(true);
    expect(d.asked[0]).toEqual({
      video: {
        deviceId: { exact: 'cam-1' },
        width: { ideal: 320 },
        height: { ideal: 240 },
        frameRate: { ideal: 15, max: 20 },
      },
    });
    expect(m.cam.value).toBe(true);
    expect(m.camTrack).toBe(d.opened[0]);
    expect(m.camStream.value).toBeInstanceOf(FakeStream);
    // another camera while it is on: the new one opens and the old one stops
    await m.chooseCam('cam-2');
    expect(localStorage.getItem('tw-cam')).toBe('"cam-2"');
    expect(d.opened[0]!.readyState).toBe('ended');
    expect(m.camTrack).toBe(d.opened[1]);
    await m.setCam(false);
    expect(d.opened[1]!.readyState).toBe('ended');
    expect([m.cam.value, m.camStream.value, m.camTrack]).toEqual([false, null, null]);
    expect(swaps).toHaveBeenCalledTimes(3);
  });

  it('explains a camera that does not open, and one that cannot be used at all', async () => {
    await new LocalMedia().setCam(true);
    expect(texts()).toEqual(['ใช้กล้องไม่ได้ ลองเปิดเว็บผ่าน HTTPS']);
    const d = devices();
    d.getUserMedia.mockRejectedValueOnce(denied('NotReadableError'));
    const m = new LocalMedia();
    await m.setCam(true);
    expect(m.cam.value).toBe(false);
    expect(texts().at(-1)).toBe('กล้องถูกแอปอื่นใช้อยู่');
  });

  it('shares the screen as detail, and stops sharing when the browser bar ends it', async () => {
    const d = devices();
    const m = new LocalMedia();
    await m.setShare(true);
    expect(d.asked[0]).toEqual({
      video: { width: { max: 2560 }, height: { max: 2560 }, frameRate: { ideal: 10, max: 15 } },
      audio: false,
    });
    const track = d.opened[0]!;
    expect(track.contentHint).toBe('detail');
    expect(m.share.value).toBe(true);
    expect(m.screenTrack).toBe(track);
    track.dispatchEvent(new Event('ended'));
    expect(m.share.value).toBe(false);
    expect(m.screenStream.value).toBeNull();
  });

  it('says nothing when the person cancels the screen picker, and explains other failures', async () => {
    const m = new LocalMedia();
    await m.setShare(true);
    expect(texts()).toEqual(['เบราว์เซอร์นี้แชร์จอไม่ได้']);
    const d = devices();
    d.getDisplayMedia.mockRejectedValueOnce(denied('NotAllowedError'));
    await m.setShare(true);
    expect(texts()).toHaveLength(1);
    d.getDisplayMedia.mockRejectedValueOnce(denied('NotFoundError'));
    await m.setShare(true);
    expect(m.share.value).toBe(false);
    expect(texts().at(-1)).toBe('ไม่พบการแชร์จอในเครื่องนี้');
  });

  it('lists the devices, or none when the browser will not say', async () => {
    const d = devices();
    const m = new LocalMedia();
    expect(await m.devices()).toEqual([{ kind: 'audioinput', deviceId: 'm1', label: 'Mic' }]);
    d.enumerateDevices.mockRejectedValueOnce(new Error('no'));
    expect(await m.devices()).toEqual([]);
  });

  it('stops everything when leaving the house', async () => {
    const d = devices();
    const m = new LocalMedia();
    await m.setMic(true);
    await m.setCam(true);
    await m.setShare(true);
    m.stopAll();
    expect(d.opened.map((t) => t.readyState)).toEqual(['ended', 'ended', 'ended']);
    expect([m.mic.value, m.cam.value, m.share.value]).toEqual([false, false, false]);
    expect(FakeCtx.all[0]!.closed).toBe(true);
  });
});

describe('LocalMedia: privacy controls', () => {
  it('shows elapsed whole seconds with minutes, then hours, even after the clock moves backwards', () => {
    expect(mediaDuration(-1000)).toBe('00:00');
    expect(mediaDuration(61_999)).toBe('01:01');
    expect(mediaDuration(3_599_999)).toBe('59:59');
    expect(mediaDuration(3_600_000)).toBe('1:00:00');
    expect(mediaDuration(25 * 3_600_000 + 122_000)).toBe('25:02:02');
  });

  it('times each live source from permission, through device changes, until muted or stopped', async () => {
    devices();
    const m = new LocalMedia();
    const since = () => mediaKinds.map((kind) => m.startedAt(kind));
    const opening = m.setMic(true);
    expect(since()).toEqual([0, 0, 0]);
    vi.advanceTimersByTime(500);
    await opening;
    const start = Date.now();
    vi.advanceTimersByTime(500);
    await m.setCam(true);
    vi.advanceTimersByTime(500);
    await m.setShare(true);
    vi.advanceTimersByTime(500);
    await m.chooseMic('mic-2');
    await m.chooseCam('cam-2');
    expect(since()).toEqual([start, start + 500, start + 1000]);
    await m.setMic(false);
    expect(m.startedAt('mic')).toBe(0);
    vi.advanceTimersByTime(500);
    await m.setMic(true);
    m.screenTrack!.dispatchEvent(new Event('ended'));
    expect(since()).toEqual([start + 2000, start + 500, 0]);
    m.stopBroadcast();
    expect(since()).toEqual([0, 0, 0]);
  });

  it('cancels pending permissions on a room change and preserves already active devices', async () => {
    const d = devices();
    const m = new LocalMedia();
    await m.setCam(true);
    const pending = Promise.all([m.setMic(true), m.setShare(true)]);
    m.cancelInactive();
    await pending;
    expect(d.opened.map((t) => t.readyState)).toEqual(['live', 'ended', 'ended']);
    expect(m.camTrack).toBe(d.opened[0]);
    await m.setCam(false);
    await Promise.all([m.setMic(true), m.setShare(true)]);
    const camera = m.setCam(true);
    m.cancelInactive();
    await camera;
    expect(d.opened.slice(3).map((t) => t.readyState)).toEqual(['live', 'live', 'ended']);
    expect([m.mic.value, m.cam.value, m.share.value]).toEqual([true, false, true]);
    await m.setMic(false);
    m.cancelInactive();
    expect(d.opened[3]!.readyState).toBe('ended');
    expect(m.rawTrack).toBeNull();
    m.stopAll();
  });

  it('stop all revokes pending and live tracks without disabling the next call or leaving push-to-talk held', async () => {
    const d = devices();
    const m = new LocalMedia();
    const open = () => Promise.all([m.setMic(true), m.setCam(true), m.setShare(true)]);
    const pending = open();
    m.stopBroadcast();
    await pending;
    expect(d.opened.map((t) => t.readyState)).toEqual(['ended', 'ended', 'ended']);
    expect([m.rawTrack, m.camTrack, m.screenTrack]).toEqual([null, null, null]);
    await open();
    m.setPushToTalk(true);
    m.talk(true);
    expect(m.rawTrack?.enabled).toBe(true);
    m.stopBroadcast();
    expect(d.opened.slice(3).map((t) => t.readyState)).toEqual(['ended', 'ended', 'ended']);
    expect([m.mic.value, m.cam.value, m.share.value]).toEqual([false, false, false]);
    expect([m.micInput.value, m.camStream.value, m.screenStream.value]).toEqual([null, null, null]);
    expect(vi.getTimerCount()).toBe(0);
    expect(FakeCtx.all[0]!.closed).toBe(false);
    await open();
    expect([m.mic.value, m.cam.value, m.share.value]).toEqual([true, true, true]);
    expect(m.rawTrack?.enabled).toBe(false);
    m.talk(true);
    expect(m.rawTrack?.enabled).toBe(true);
    m.stopAll();
  });
});

describe('LocalMedia: mobile connectivity and pending permissions', () => {
  it('adapts both video sources to network changes without reopening devices or changing the mic', async () => {
    const connection = Object.assign(new EventTarget(), { effectiveType: '3g', saveData: false });
    Object.defineProperty(navigator, 'connection', { configurable: true, value: connection });
    const remove = vi.spyOn(connection, 'removeEventListener');
    const d = devices();
    const m = new LocalMedia();
    await m.setCam(true);
    await m.setShare(true);
    await m.setMic(true);
    expect(d.asked[0]).toMatchObject({ video: { width: { ideal: 240 }, frameRate: { ideal: 8 } } });
    expect(d.asked[1]).toMatchObject({
      video: { width: { max: 1280 }, height: { max: 1280 }, frameRate: { ideal: 5 } },
    });
    connection.effectiveType = '4g';
    connection.dispatchEvent(new Event('change'));
    connection.dispatchEvent(new Event('change'));
    expect(d.opened[0]!.applyConstraints).toHaveBeenCalledOnce();
    expect(d.opened[0]!.applyConstraints).toHaveBeenCalledWith(expect.objectContaining({ width: { ideal: 320 } }));
    expect(d.opened[1]!.applyConstraints).toHaveBeenCalledWith({
      width: { max: 2560 },
      height: { max: 2560 },
      frameRate: { ideal: 10, max: 15 },
    });
    connection.saveData = true;
    connection.dispatchEvent(new Event('change'));
    expect(d.opened[1]!.applyConstraints).toHaveBeenLastCalledWith({
      width: { max: 1280 },
      height: { max: 1280 },
      frameRate: { ideal: 5, max: 8 },
    });
    expect(d.opened[2]!.applyConstraints).not.toHaveBeenCalled();
    expect(d.opened).toHaveLength(3);
    m.stopAll();
    expect(remove).toHaveBeenCalledWith('change', expect.any(Function));
  });

  it('remembers the choice and keeps active tracks if a browser rejects an update', async () => {
    const d = devices();
    const m = new LocalMedia();
    const opening = m.setCam(true);
    m.setSaveData(true);
    await opening;
    expect(d.opened[0]!.applyConstraints).toHaveBeenCalledWith(expect.objectContaining({ width: { ideal: 240 } }));
    m.stopAll();
    const next = new LocalMedia();
    expect(next.saveData.value).toBe(true);
    await next.setShare(true);
    expect(d.asked[1]).toMatchObject({ video: { frameRate: { ideal: 5 } } });
    d.opened[1]!.applyConstraints.mockRejectedValueOnce(denied('OverconstrainedError'));
    next.setSaveData(false);
    await Promise.resolve();
    expect(next.screenTrack?.readyState).toBe('live');
    next.stopAll();
  });

  it('releases every capture that finishes after leaving a house', async () => {
    const d = devices();
    const m = new LocalMedia();
    const opening = Promise.all([m.setMic(true), m.setCam(true), m.setShare(true)]);
    m.stopAll();
    await opening;
    expect(d.opened.map((t) => t.readyState)).toEqual(['ended', 'ended', 'ended']);
    expect([m.rawTrack, m.camTrack, m.screenTrack]).toEqual([null, null, null]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ignores superseded permissions and stale camera events', async () => {
    const d = devices();
    const m = new LocalMedia();
    await Promise.all([m.setCam(true), m.setCam(true)]);
    expect(d.opened[0]!.readyState).toBe('ended');
    expect(m.camTrack).toBe(d.opened[1]);
    await m.chooseCam('other');
    d.opened[1]!.dispatchEvent(new Event('ended'));
    expect(m.camTrack).toBe(d.opened[2]);
    d.opened[2]!.dispatchEvent(new Event('ended'));
    expect(m.cam.value).toBe(false);
    m.stopAll();
  });
});

describe('LocalMedia: switching a microphone', () => {
  it('mutes the previous device immediately and keeps the new one muted', async () => {
    const d = devices();
    const m = new LocalMedia();
    await m.setMic(true);
    const changing = m.chooseMic('other');
    void m.setMic(false);
    expect(d.opened[0]!.enabled).toBe(false);
    await changing;
    expect(d.opened[1]!.enabled).toBe(false);
    m.stopAll();
  });

  it('never sends the previous mic when a failed device switch is displayed as muted', async () => {
    const d = devices();
    const m = new LocalMedia();
    await m.setMic(true);
    d.getUserMedia.mockRejectedValueOnce(denied('NotAllowedError'));
    await m.chooseMic('other');
    expect(m.mic.value).toBe(false);
    expect(m.micTrack?.enabled).toBe(false);
    m.stopAll();
  });

  it('can reopen a mic immediately after releasing an unfinished request', async () => {
    const d = devices();
    const m = new LocalMedia();
    const stale = m.setMic(true);
    m.releaseMic();
    await Promise.all([stale, m.setMic(true)]);
    expect(d.opened[0]!.readyState).toBe('ended');
    expect(m.micTrack).toBe(d.opened[1]);
    m.stopAll();
  });
});

it('keeps house devices off in a guest call, including pending grants and shortcut requests', async () => {
  const d = devices();
  const media = new LocalMedia();
  await media.setMic(true);
  const pending = Promise.all([media.setCam(true), media.setShare(true)]);
  const resume = media.holdBroadcast();
  await pending;
  await Promise.all([media.setMic(true), media.setCam(true), media.setShare(true)]);
  expect(d.opened).toHaveLength(3);
  expect(d.opened.every((t) => t.readyState === 'ended')).toBe(true);
  resume();
  expect([media.mic.value, media.cam.value, media.share.value]).toEqual([false, false, false]);
  await media.setMic(true);
  expect(media.mic.value).toBe(true);
  media.stopAll();
});

it('stops live and pending media while in the seminar audience and never auto-restores capture', async () => {
  const d = devices();
  const media = new LocalMedia();
  await media.setMic(true);
  const pending = Promise.all([media.setCam(true), media.setShare(true)]);
  media.setAudience(true);
  await pending;
  expect(d.opened).toHaveLength(3);
  expect(d.opened.every((t) => t.readyState === 'ended')).toBe(true);
  await Promise.all([media.setMic(true), media.setCam(true), media.setShare(true)]);
  expect(d.opened).toHaveLength(3);
  media.setAudience(false);
  expect([media.mic.value, media.cam.value, media.share.value]).toEqual([false, false, false]);
  await media.setMic(true);
  expect(media.mic.value).toBe(true);
  media.stopAll();
});

it('refuses to record over a live call and keeps shortcuts off during a private clip and preview', async () => {
  const d = devices();
  const media = new LocalMedia();
  await media.setMic(true);
  expect(media.holdForClip()).toBeUndefined();
  expect(media.mic.value).toBe(true);
  await media.setMic(false);
  const release = media.holdForClip()!;
  expect(d.opened[0]!.readyState).toBe('ended');
  await Promise.all([media.setMic(true), media.setCam(true), media.setShare(true)]);
  expect(d.opened).toHaveLength(1);
  const leaveGuests = media.holdBroadcast();
  release();
  await media.setMic(true);
  expect(media.mic.value).toBe(false);
  leaveGuests();
  await media.setMic(true);
  expect(media.mic.value).toBe(true);
  media.stopAll();
});

describe('LocalMedia: switching the camera in a call', () => {
  /** A camera whose track says which way it looks and which device it is. */
  const settings = (t: FakeTrack, s: MediaTrackSettings) => Object.assign(t, { getSettings: () => s });

  it('flips a phone between front and back and keeps the call on', async () => {
    const d = devices();
    const m = new LocalMedia();
    await m.setCam(true);
    const front = settings(d.opened[0]!, { deviceId: 'front', facingMode: 'user' });
    const sent: unknown[] = [];
    m.onTracks = () => sent.push(m.camTrack);
    await m.flipCam();
    const back = d.opened[1]!;
    expect(front.readyState).toBe('ended');
    expect(d.asked[1]?.video).toMatchObject({ facingMode: { exact: 'environment' } });
    expect(m.camTrack).toBe(back);
    expect(sent).toEqual([back]);
    expect(m.cam.value).toBe(true);
    // a browser that does not say which way a track looks: the next flip still turns back
    await m.flipCam();
    expect(d.asked[2]?.video).toMatchObject({ facingMode: { exact: 'user' } });
    m.stopAll();
  });

  it('brings the previous camera back when the other one will not open', async () => {
    const d = devices();
    const m = new LocalMedia();
    await m.setCam(true);
    settings(d.opened[0]!, { deviceId: 'one' });
    d.getUserMedia.mockRejectedValueOnce(denied('NotReadableError'));
    await m.chooseCam('two');
    expect(d.asked.at(-1)?.video).toMatchObject({ deviceId: { exact: 'one' } });
    expect(m.cam.value).toBe(true);
    expect(m.camTrack?.readyState).toBe('live');
    expect(m.camDevice.value).toBe('');
    expect(texts()).toContain('สลับกล้องไม่สำเร็จ');

    // neither opens: the camera goes off
    d.getUserMedia.mockRejectedValueOnce(denied('NotReadableError')).mockRejectedValueOnce(denied('NotReadableError'));
    await m.chooseCam('two');
    expect(m.cam.value).toBe(false);
    expect(m.camTrack).toBeNull();
    m.stopAll();
  });

  it("uses the device's own camera when the remembered one is gone", async () => {
    const d = devices();
    localStorage.setItem('tw-cam', JSON.stringify('gone'));
    const m = new LocalMedia();
    d.getUserMedia.mockRejectedValueOnce(denied('OverconstrainedError'));
    await m.setCam(true);
    expect(m.cam.value).toBe(true);
    expect(d.asked.at(-1)?.video).not.toHaveProperty('deviceId');
    m.stopAll();
  });
});
