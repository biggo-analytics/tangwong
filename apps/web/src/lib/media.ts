import { signal } from '@preact/signals';
import { toast } from './store';
import { storeGet, storeSet } from './util';
import { asFx, buildFx, type FxGraph, type VoiceFx } from './voicefx';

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
 *
 * `micTrack` is the track that goes out: the raw capture (`rawTrack`) as it is, or, while a voice effect is on, the
 * output of a WebAudio graph fed by the raw capture. The level meter and the on/off gate (mute, push-to-talk) work
 * on both, so the effect never outlives a mute.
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
  /** The voice effect ('' for none), kept per device. */
  readonly fx = signal<VoiceFx>(asFx(storeGet('tw-voicefx', '')));
  /** Whether I hear my own processed voice (never kept: it howls without headphones). */
  readonly monitor = signal(false);
  /** The track the mesh sends: `rawTrack`, or the effect's output. */
  micTrack: MediaStreamTrack | null = null;
  /** The microphone capture itself (meter, talking, gate). */
  rawTrack: MediaStreamTrack | null = null;
  camTrack: MediaStreamTrack | null = null;
  screenTrack: MediaStreamTrack | null = null;
  onTracks?: () => void;
  private meter: { timer: ReturnType<typeof setInterval>; src: MediaStreamAudioSourceNode } | null = null;
  /** One AudioContext for the level meter, kept for the whole visit. */
  private meterCtx: AudioContext | null = null;
  private fxGraph: {
    graph: FxGraph;
    src: MediaStreamAudioSourceNode;
    dest: MediaStreamAudioDestinationNode | null;
  } | null = null;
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
      this.gate(false);
      this.mic.value = false;
      this.level.value = 0;
      this.onTracks?.();
      return;
    }
    if (!fresh && this.rawTrack?.readyState === 'live') {
      this.gate(!this.pushToTalk.value || this.pttDown);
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
      this.rawTrack?.stop();
      this.rawTrack = stream.getAudioTracks()[0] ?? null;
      const on = this.wantMic;
      this.mic.value = on && !!this.rawTrack;
      this.startMeter(stream);
      this.applyFx(on && (!this.pushToTalk.value || this.pttDown));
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
    if (this.rawTrack?.readyState === 'live') return;
    this.rawTrack = null;
    this.micTrack = null;
    await this.setMic(true, true);
  }

  /** Let go of the microphone for real: the capture stops and the browser's recording indicator goes away. */
  releaseMic() {
    this.wantMic = false;
    this.rawTrack?.stop();
    this.rawTrack = null;
    this.micTrack?.stop();
    this.micTrack = null;
    this.dropFx();
    this.monitor.value = false;
    this.mic.value = false;
    this.stopMeter();
    this.onTracks?.();
  }

  /** Push-to-talk: hold Space. */
  talk(down: boolean) {
    this.pttDown = down;
    if (this.rawTrack && this.pushToTalk.value && this.mic.value) this.gate(down);
  }

  setPushToTalk(on: boolean) {
    this.pushToTalk.value = on;
    storeSet('tw-ptt', on);
    this.gate(this.mic.value && (!on || this.pttDown));
  }

  async setNoiseSuppression(on: boolean) {
    this.noiseSuppression.value = on;
    storeSet('tw-ns', on);
    if (this.mic.value) await this.setMic(true, true);
    else if (this.rawTrack) this.releaseMic();
  }

  async chooseMic(id: string) {
    this.micDevice.value = id;
    storeSet('tw-mic', id);
    if (this.mic.value) await this.setMic(true, true);
    else if (this.rawTrack) this.releaseMic();
  }

  /** Pick the voice effect. Call it from the click (the audio context may only start from a gesture). */
  setFx(fx: VoiceFx) {
    this.fx.value = fx;
    storeSet('tw-voicefx', fx);
    this.audioCtx()
      ?.resume()
      .catch(() => undefined);
    if (this.rawTrack) this.applyFx(this.rawTrack.enabled);
  }

  /** Hear my own processed voice (only while the mic is open). */
  setMonitor(on: boolean) {
    if (on && !this.rawTrack) return toast('เปิดไมค์ก่อนถึงจะลองฟังเสียงตัวเองได้');
    this.monitor.value = on;
    this.audioCtx()
      ?.resume()
      .catch(() => undefined);
    if (this.rawTrack) this.applyFx(this.rawTrack.enabled);
  }

  /** Open or close the gate: mute, push-to-talk. Both tracks, so the effect's output goes quiet with the mic. */
  private gate(on: boolean) {
    if (this.rawTrack) this.rawTrack.enabled = on;
    if (this.micTrack) this.micTrack.enabled = on;
  }

  /** The one AudioContext (meter, effect, monitor); null where the browser has none. */
  private audioCtx(): AudioContext | null {
    try {
      this.meterCtx ??= new AudioContext();
      return this.meterCtx;
    } catch {
      return null;
    }
  }

  /**
   * Choose what the mesh sends: the raw capture for the plain voice (no graph, no AudioContext work), otherwise the
   * output of the effect graph. The new track is handed over through `onTracks` (replaceTrack, no renegotiation)
   * before the old graph is torn down. If the graph cannot be built, the plain voice goes out and a toast says so.
   */
  private applyFx(open: boolean) {
    const raw = this.rawTrack;
    const old = this.fxGraph;
    const oldSent = this.micTrack;
    this.fxGraph = null;
    let sent = raw;
    if (raw && (this.fx.value || this.monitor.value)) {
      try {
        const ctx = this.audioCtx();
        if (!ctx?.createMediaStreamDestination) throw new Error('no audio graph');
        void ctx.resume().catch(() => undefined);
        const src = ctx.createMediaStreamSource(new MediaStream([raw]));
        const graph = buildFx(ctx, src, this.fx.value);
        let dest: MediaStreamAudioDestinationNode | null = null;
        if (this.fx.value) {
          dest = ctx.createMediaStreamDestination();
          graph.output.connect(dest);
          sent = dest.stream.getAudioTracks()[0] ?? raw;
        }
        if (this.monitor.value) graph.output.connect(ctx.destination);
        this.fxGraph = { graph, src, dest };
      } catch {
        this.fx.value = '';
        this.monitor.value = false;
        storeSet('tw-voicefx', '');
        toast('เปลี่ยนเสียงไม่ได้บนเครื่องนี้ ใช้เสียงปกติแทน');
        sent = raw;
      }
    }
    this.micTrack = sent;
    if (sent) sent.enabled = open;
    if (raw) raw.enabled = open;
    this.onTracks?.();
    if (old) this.stopGraph(old);
    if (oldSent && oldSent !== raw && oldSent !== sent) oldSent.stop();
  }

  private stopGraph(g: NonNullable<LocalMedia['fxGraph']>) {
    g.graph.stop();
    g.src.disconnect();
    g.dest?.disconnect();
  }

  /** Take the effect graph down (the mic is going away). */
  private dropFx() {
    if (this.fxGraph) this.stopGraph(this.fxGraph);
    this.fxGraph = null;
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
        this.level.value = this.rawTrack?.enabled ? Math.min(1, peak / 64) : 0;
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
