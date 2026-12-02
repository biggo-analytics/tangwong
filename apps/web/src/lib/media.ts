import { signal } from '@preact/signals';
import { toast } from './store';
import { storeGet, storeSet } from './util';

function explain(e: unknown, what: string): string {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError') return `เบราว์เซอร์ไม่อนุญาตให้ใช้${what} กดรูปกุญแจข้างช่อง URL เพื่ออนุญาต`;
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return `ไม่พบ${what}ในเครื่องนี้`;
  if (name === 'NotReadableError') return `${what}ถูกแอปอื่นใช้อยู่`;
  return `เปิด${what}ไม่สำเร็จ`;
}

/**
 * Local microphone, camera and screen. Camera and screen tracks are stopped when switched off. The mic is
 * only muted (track disabled, silence goes out) while in the house: starting and stopping a capture with
 * echo cancellation makes the system switch audio modes (and Bluetooth headsets switch profiles), which
 * cuts everyone else's voice for a second or two. The mic is let go for real when leaving (`stopAll`),
 * or when its device or settings change while it is off. Peers receive tracks through Mesh via `onTracks`.
 */
export class LocalMedia {
  readonly mic = signal(false);
  readonly cam = signal(false);
  readonly share = signal(false);
  readonly camStream = signal<MediaStream | null>(null);
  readonly screenStream = signal<MediaStream | null>(null);
  readonly level = signal(0);
  readonly micDevice = signal<string>(storeGet('tw-mic', ''));
  readonly camDevice = signal<string>(storeGet('tw-cam', ''));
  readonly noiseSuppression = signal<boolean>(storeGet('tw-ns', true));
  readonly pushToTalk = signal<boolean>(storeGet('tw-ptt', false));
  micTrack: MediaStreamTrack | null = null;
  camTrack: MediaStreamTrack | null = null;
  screenTrack: MediaStreamTrack | null = null;
  onTracks?: () => void;
  private meter: { timer: ReturnType<typeof setInterval>; src: MediaStreamAudioSourceNode } | null = null;
  /** One AudioContext for the level meter, kept for the whole visit. */
  private meterCtx: AudioContext | null = null;
  private pttDown = false;
  /** A capture being opened, and whether the mic should be on once it is (clicks can come faster). */
  private opening: Promise<void> | null = null;
  private wantMic = false;

  get supported() {
    return !!navigator.mediaDevices?.getUserMedia;
  }

  /** Mic on or off. Off only mutes; `fresh` forces a new capture (another device or new settings). */
  async setMic(on: boolean, fresh = false) {
    this.wantMic = on;
    if (this.opening) {
      // a capture is still opening: it will apply the latest wish when it lands
      if (!on) this.mic.value = false;
      return this.opening;
    }
    if (!on) {
      if (this.micTrack) this.micTrack.enabled = false;
      this.mic.value = false;
      this.level.value = 0;
      this.onTracks?.();
      return;
    }
    if (!fresh && this.micTrack?.readyState === 'live') {
      this.micTrack.enabled = !this.pushToTalk.value || this.pttDown;
      this.mic.value = true;
      this.onTracks?.();
      return;
    }
    if (!this.supported) return toast('เบราว์เซอร์นี้ใช้ไมค์ไม่ได้ (ต้องเปิดผ่าน https)');
    this.opening = this.capture();
    try {
      await this.opening;
    } finally {
      this.opening = null;
    }
  }

  private async capture() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: this.micDevice.value ? { exact: this.micDevice.value } : undefined,
          echoCancellation: true,
          noiseSuppression: this.noiseSuppression.value,
          autoGainControl: true,
        },
      });
      this.micTrack?.stop();
      this.micTrack = stream.getAudioTracks()[0] ?? null;
      const on = this.wantMic;
      if (this.micTrack) this.micTrack.enabled = on && (!this.pushToTalk.value || this.pttDown);
      this.mic.value = on && !!this.micTrack;
      this.startMeter(stream);
      this.onTracks?.();
    } catch (e) {
      this.mic.value = false;
      toast(explain(e, 'ไมค์'));
    }
  }

  async setCam(on: boolean) {
    if (!on) {
      this.camTrack?.stop();
      this.camTrack = null;
      this.cam.value = false;
      this.camStream.value = null;
      this.onTracks?.();
      return;
    }
    if (!this.supported) return toast('เบราว์เซอร์นี้ใช้กล้องไม่ได้ (ต้องเปิดผ่าน https)');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          deviceId: this.camDevice.value ? { exact: this.camDevice.value } : undefined,
          width: { ideal: 320 },
          height: { ideal: 240 },
          frameRate: { ideal: 15, max: 20 },
        },
      });
      this.camTrack?.stop();
      this.camTrack = stream.getVideoTracks()[0] ?? null;
      this.cam.value = !!this.camTrack;
      this.camStream.value = stream;
      this.onTracks?.();
    } catch (e) {
      this.cam.value = false;
      toast(explain(e, 'กล้อง'));
    }
  }

  async setShare(on: boolean) {
    if (!on) {
      this.screenTrack?.stop();
      this.screenTrack = null;
      this.share.value = false;
      this.screenStream.value = null;
      this.onTracks?.();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) return toast('เบราว์เซอร์นี้แชร์จอไม่ได้');
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 10, max: 15 } },
        audio: false,
      });
      this.screenTrack?.stop();
      this.screenTrack = stream.getVideoTracks()[0] ?? null;
      if (this.screenTrack) {
        this.screenTrack.contentHint = 'detail';
        this.screenTrack.addEventListener('ended', () => void this.setShare(false));
      }
      this.share.value = !!this.screenTrack;
      this.screenStream.value = stream;
      this.onTracks?.();
    } catch (e) {
      this.share.value = false;
      if (!(e instanceof DOMException && e.name === 'NotAllowedError')) toast(explain(e, 'การแชร์จอ'));
    }
  }

  /** Back on screen: if the mic should be on but the system took it away (phones do), open it again. */
  async refreshMic() {
    if (!this.wantMic || this.opening) return;
    if (this.micTrack?.readyState === 'live') return;
    this.micTrack = null;
    await this.setMic(true, true);
  }

  /** Let go of the microphone for real: the capture stops and the browser's recording indicator goes away. */
  releaseMic() {
    this.wantMic = false;
    this.micTrack?.stop();
    this.micTrack = null;
    this.mic.value = false;
    this.stopMeter();
    this.onTracks?.();
  }

  /** Push-to-talk: hold Space. */
  talk(down: boolean) {
    this.pttDown = down;
    if (this.micTrack && this.pushToTalk.value && this.mic.value) this.micTrack.enabled = down;
  }

  setPushToTalk(on: boolean) {
    this.pushToTalk.value = on;
    storeSet('tw-ptt', on);
    if (this.micTrack) this.micTrack.enabled = this.mic.value && (!on || this.pttDown);
  }

  async setNoiseSuppression(on: boolean) {
    this.noiseSuppression.value = on;
    storeSet('tw-ns', on);
    if (this.mic.value) await this.setMic(true, true);
    else if (this.micTrack) this.releaseMic();
  }

  async chooseMic(id: string) {
    this.micDevice.value = id;
    storeSet('tw-mic', id);
    if (this.mic.value) await this.setMic(true, true);
    else if (this.micTrack) this.releaseMic();
  }

  async chooseCam(id: string) {
    this.camDevice.value = id;
    storeSet('tw-cam', id);
    if (this.cam.value) await this.setCam(true);
  }

  async devices(): Promise<MediaDeviceInfo[]> {
    try {
      return await navigator.mediaDevices.enumerateDevices();
    } catch {
      return [];
    }
  }

  stopAll() {
    this.releaseMic();
    void this.meterCtx?.close().catch(() => undefined);
    this.meterCtx = null;
    void this.setCam(false);
    void this.setShare(false);
  }

  private startMeter(stream: MediaStream) {
    this.stopMeter();
    try {
      this.meterCtx ??= new AudioContext();
      const ctx = this.meterCtx;
      const an = ctx.createAnalyser();
      an.fftSize = 512;
      const src = ctx.createMediaStreamSource(stream);
      src.connect(an);
      const buf = new Uint8Array(an.fftSize);
      const timer = setInterval(() => {
        an.getByteTimeDomainData(buf);
        let peak = 0;
        for (const b of buf) peak = Math.max(peak, Math.abs(b - 128));
        this.level.value = this.micTrack?.enabled ? Math.min(1, peak / 64) : 0;
      }, 120);
      this.meter = { timer, src };
    } catch {
      // metering is optional
    }
  }

  private stopMeter() {
    if (!this.meter) return;
    clearInterval(this.meter.timer);
    this.meter.src.disconnect();
    this.meter = null;
    this.level.value = 0;
  }
}
