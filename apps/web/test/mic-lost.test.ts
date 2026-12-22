import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalMedia, MIC_RETRY_MS, MIC_WATCH_MS } from '../src/lib/media';
import { toasts } from '../src/lib/store';

/** A fake mic track: `end()` is what the browser does when another app takes the device (readyState ends, 'ended' fires). */
class FakeTrack extends EventTarget {
  kind = 'audio';
  enabled = true;
  muted = false;
  readyState: 'live' | 'ended' = 'live';
  constructor(public deviceId = 'dev-a') {
    super();
  }
  getSettings = () => ({ deviceId: this.deviceId });
  stop() {
    this.readyState = 'ended'; // stop() itself fires no event
  }
  end() {
    this.readyState = 'ended';
    this.dispatchEvent(new Event('ended'));
  }
}

let tracks: FakeTrack[];
let gum: ReturnType<typeof vi.fn>;
let said: string[];
let unsub: () => void;
let devices: { kind: string; deviceId: string }[];

function mediaOn() {
  const m = new LocalMedia();
  const swaps: (MediaStreamTrack | null)[] = [];
  m.onTracks = () => swaps.push(m.micTrack);
  return { m, swaps };
}

beforeEach(() => {
  vi.useFakeTimers();
  tracks = [];
  devices = [{ kind: 'audioinput', deviceId: 'dev-a' }];
  gum = vi.fn(async (c: { audio: { deviceId?: { exact: string } } }) => {
    const id = c.audio.deviceId?.exact ?? 'default';
    const t = new FakeTrack(id === 'default' ? 'dev-a' : id);
    tracks.push(t);
    return { getAudioTracks: () => [t] };
  });
  vi.stubGlobal('navigator', {
    mediaDevices: Object.assign(new EventTarget(), {
      getUserMedia: gum,
      enumerateDevices: async () => devices,
    }),
  });
  vi.stubGlobal(
    'AudioContext',
    class {
      state = 'running';
      createAnalyser() {
        return { fftSize: 0, getByteTimeDomainData() {} };
      }
      createMediaStreamSource() {
        return { connect() {}, disconnect() {} };
      }
      async resume() {
        this.state = 'running';
      }
      addEventListener() {}
    },
  );
  toasts.value = [];
  said = [];
  unsub = toasts.subscribe((l) => {
    for (const t of l) if (!said.includes(t.text)) said.push(t.text);
  });
});
afterEach(() => {
  unsub();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a mic that is taken away', () => {
  it('opens again when the track ends (another app took the device) and hands the new track to the links', async () => {
    const { m, swaps } = mediaOn();
    await m.setMic(true);
    expect(gum).toHaveBeenCalledTimes(1);
    const first = tracks[0]!;
    swaps.length = 0;

    first.end();
    await vi.advanceTimersByTimeAsync(10);
    expect(gum).toHaveBeenCalledTimes(2);
    expect(m.rawTrack).toBe(tracks[1]);
    expect(m.micTrack).toBe(tracks[1]);
    expect(m.mic.value).toBe(true);
    expect(swaps.at(-1)).toBe(tracks[1]); // Mesh.syncTracks replaces the sender's track with this one
    m.releaseMic();
  });

  it('notices an ended track even when no event came, on the next look', async () => {
    const { m } = mediaOn();
    await m.setMic(true);
    tracks[0]!.readyState = 'ended';
    await vi.advanceTimersByTimeAsync(MIC_WATCH_MS + 10);
    expect(gum).toHaveBeenCalledTimes(2);
    m.releaseMic();
  });

  it('opens again when the system holds the mic muted for two looks, but not for a blip', async () => {
    const { m } = mediaOn();
    await m.setMic(true);
    tracks[0]!.muted = true;
    await vi.advanceTimersByTimeAsync(MIC_WATCH_MS + 10);
    tracks[0]!.muted = false; // a blip: it came back by itself
    await vi.advanceTimersByTimeAsync(MIC_WATCH_MS * 3);
    expect(gum).toHaveBeenCalledTimes(1);

    tracks[0]!.muted = true;
    await vi.advanceTimersByTimeAsync(MIC_WATCH_MS * 2 + 10);
    expect(gum).toHaveBeenCalledTimes(2);
    m.releaseMic();
  });

  it('opens again when its device disappears from the list (devicechange)', async () => {
    const { m } = mediaOn();
    await m.setMic(true);
    devices = [{ kind: 'audioinput', deviceId: 'dev-b' }];
    (navigator.mediaDevices as unknown as EventTarget).dispatchEvent(new Event('devicechange'));
    await vi.advanceTimersByTimeAsync(10);
    expect(gum).toHaveBeenCalledTimes(2);
    m.releaseMic();
  });

  it('falls back to the default mic when the chosen one is gone', async () => {
    const { m } = mediaOn();
    m.micDevice.value = 'unplugged';
    gum.mockImplementationOnce(async () => {
      throw new DOMException('gone', 'OverconstrainedError');
    });
    await m.setMic(true);
    expect(gum).toHaveBeenCalledTimes(2);
    expect(m.mic.value).toBe(true);
    expect(said.some((t) => t.includes('ใช้ไมค์ของเครื่องแทน'))).toBe(true);
    m.releaseMic();
  });

  it('keeps trying with growing waits, says so once, and stops for a person who muted on purpose', async () => {
    const { m } = mediaOn();
    await m.setMic(true);
    gum.mockImplementation(async () => {
      throw new DOMException('busy', 'NotReadableError');
    });
    tracks[0]!.end();
    await vi.advanceTimersByTimeAsync(10);
    expect(gum).toHaveBeenCalledTimes(2); // first try at once
    await vi.advanceTimersByTimeAsync(MIC_RETRY_MS[0] + MIC_WATCH_MS);
    expect(gum).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(MIC_RETRY_MS[1] + MIC_WATCH_MS);
    expect(gum).toHaveBeenCalledTimes(4);
    expect(said.filter((t) => t.includes('ไมค์หลุด')).length).toBe(1);

    // the other app lets go: the next try works and the voice is back
    gum.mockImplementation(async () => {
      const t = new FakeTrack();
      tracks.push(t);
      return { getAudioTracks: () => [t] };
    });
    await vi.advanceTimersByTimeAsync(MIC_RETRY_MS[2] + MIC_WATCH_MS);
    expect(m.mic.value).toBe(true);
    expect(m.rawTrack?.readyState).toBe('live');

    // muted on purpose: a later end is nobody's business
    await m.setMic(false);
    const n = gum.mock.calls.length;
    m.rawTrack?.stop();
    await vi.advanceTimersByTimeAsync(MIC_WATCH_MS * 5);
    expect(gum.mock.calls.length).toBe(n);
    m.releaseMic();
  });

  it('does not grab the mic back in a tight loop when something keeps taking it', async () => {
    const { m } = mediaOn();
    await m.setMic(true);
    for (let i = 0; i < 5; i++) {
      tracks.at(-1)!.end();
      await vi.advanceTimersByTimeAsync(20);
    }
    expect(gum.mock.calls.length).toBeLessThan(4);
    m.releaseMic();
  });
});

describe('foreground microphone recovery', () => {
  it('retries a transient focus failure on the existing watcher and respects the push-to-talk gate', async () => {
    const { m, swaps } = mediaOn();
    m.setPushToTalk(true);
    await m.setMic(true);
    const start = m.startedAt('mic');
    tracks[0]!.stop();
    gum.mockRejectedValueOnce(new DOMException('busy', 'NotReadableError'));
    await Promise.all([m.refreshMic(), m.refreshMic()]);
    expect(gum).toHaveBeenCalledTimes(2);
    expect(m.micInput.value).toBeNull();
    expect(m.recovering.value).toBe(true);
    expect(m.transmitting.value).toBe(false);
    await m.refreshMic();
    expect(gum).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(MIC_WATCH_MS);
    expect(m.startedAt('mic')).toBe(start);
    expect(m.recovering.value).toBe(false);
    expect(m.transmitting.value).toBe(false);
    expect(swaps.at(-1)).toBe(tracks[1]);
    expect(tracks[1]!.enabled).toBe(false);
    m.talk(true);
    expect(m.transmitting.value).toBe(true);
    expect(tracks[1]!.enabled).toBe(true);
    m.setPushToTalk(false);
    m.releaseMic();
  });

  it.each(['NotAllowedError', 'SecurityError'])('does not retry when permission fails with %s', async (name) => {
    const { m } = mediaOn();
    await m.setMic(true);
    tracks[0]!.stop();
    gum.mockRejectedValueOnce(new DOMException('denied', name));
    await m.refreshMic();
    await vi.advanceTimersByTimeAsync(60_000);
    await m.refreshMic();
    expect(gum).toHaveBeenCalledTimes(2);
    expect([m.mic.value, m.transmitting.value, m.recovering.value]).toEqual([false, false, false]);
    m.releaseMic();
  });

  it('keeps deliberate mute in effect after a failed attempt', async () => {
    const { m } = mediaOn();
    await m.setMic(true);
    tracks[0]!.stop();
    gum.mockRejectedValueOnce(new DOMException('busy', 'NotReadableError'));
    await m.refreshMic();
    await m.setMic(false);
    await vi.advanceTimersByTimeAsync(60_000);
    await m.refreshMic();
    expect(gum).toHaveBeenCalledTimes(2);
    expect([m.mic.value, m.transmitting.value, m.recovering.value]).toEqual([false, false, false]);
    m.releaseMic();
  });

  it('ends an unsuccessful recovery and waits for the next explicit mic request', async () => {
    const { m } = mediaOn();
    await m.setMic(true);
    tracks[0]!.stop();
    gum.mockResolvedValue({ getAudioTracks: () => [] });
    await m.refreshMic();
    await vi.advanceTimersByTimeAsync(70_000);
    await m.refreshMic();
    expect(gum).toHaveBeenCalledTimes(2 + MIC_RETRY_MS.length);
    expect(m.mic.value).toBe(false);
    expect(m.recovering.value).toBe(false);
    expect(m.transmitting.value).toBe(false);
    expect(said.at(-1)).toContain('ต่อไมค์ไม่ได้');
    m.releaseMic();
  });
});
