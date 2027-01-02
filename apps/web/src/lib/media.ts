import { batch, computed, signal } from '@preact/signals';
import { trackEvent } from './analytics';
import { loadNoiseLevel, type NoiseLevel, saveNoiseLevel, strongConstraints } from './noise-level';
import { toast } from './store';
import { storeGet, storeSet } from './util';
import { asFx, buildFx, type FxGraph, type VoiceFx } from './voicefx';

export const mediaKinds = ['mic', 'cam', 'share'] as const;
export type MediaKind = (typeof mediaKinds)[number];

export function mediaDuration(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${seconds >= 3600 ? `${Math.floor(seconds / 3600)}:` : ''}${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`;
}

/** Only offer screen capture when the current browser and context support it. */
export const CAN_SHARE_SCREEN = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia;

function explain(e: unknown, what: string): string {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError') return `เบราว์เซอร์ไม่อนุญาตให้ใช้${what} ตรวจสิทธิ์ในการตั้งค่าเว็บไซต์`;
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return `ไม่พบ${what}ในเครื่องนี้`;
  if (name === 'NotReadableError') return `${what}ถูกแอปอื่นใช้อยู่`;
  return `เปิด${what}ไม่สำเร็จ`;
}

/**
 * Local microphone, camera and screen. Camera and screen tracks are stopped when switched off. The mic is
 * only muted (track disabled, silence goes out) while in the house: starting and stopping a capture with
 * echo cancellation makes the system switch audio modes (and Bluetooth headsets switch profiles), which
 * cuts everyone else's voice for a second or two. Privacy controls and leaving the house fully release
 * the mic, as do device or settings changes while it is off. Peers receive tracks through Mesh via `onTracks`.
 *
 * `micTrack` is the track that goes out: the raw capture (`rawTrack`) as it is, or, while a voice effect is on, the
 * output of a WebAudio graph fed by the raw capture. The level meter and the on/off gate (mute, push-to-talk) work
 * on both, so the effect never outlives a mute.
 */
/** How often the open mic is looked at (it may have been taken away without any event: another app, a headset). */
export const MIC_WATCH_MS = 3000;
/** A mic the system holds muted this long (two looks) is opened again. */
const MIC_MUTED_LOOKS = 2;
/** Waits between tries to get a lost mic back: it may take a moment for the other app or the headset to let go. */
export const MIC_RETRY_MS = [1000, 2000, 4000, 8000, 15000] as const;

/** Other local audio tools can tap the meter without making a second reader for the same track. */
export interface MicInput {
  track: MediaStreamTrack;
  context: AudioContext;
  source: MediaStreamAudioSourceNode;
}

type NetworkHint = EventTarget & { saveData?: boolean; effectiveType?: string };

/** Prefer readable screen text to high frame rates. Keep speech at the browser's native rate. */
function videoConstraints(screen: boolean, reduced: boolean): MediaTrackConstraints {
  // Only a ceiling, or a 4K or 5K screen would be too big for the bitrate. Letters blur as soon as the picture is
  // scaled, so it leaves a 2560 × 1440 screen and a tall window alone and takes little from a Retina laptop.
  if (screen) {
    const side = { max: reduced ? 1280 : 2560 };
    return { width: side, height: side, frameRate: reduced ? { ideal: 5, max: 8 } : { ideal: 10, max: 15 } };
  }
  return {
    width: { ideal: reduced ? 240 : 320 },
    height: { ideal: reduced ? 180 : 240 },
    frameRate: reduced ? { ideal: 8, max: 10 } : { ideal: 15, max: 20 },
  };
}

export class LocalMedia {
  readonly saveData = signal(storeGet<boolean>('tw-save-data', false) === true);
  private connection = (navigator as Navigator & { connection?: NetworkHint }).connection;
  private reduced = this.reduceVideo();
  private audience = false;
  private suspended = 0;

  /** Independent holds for the guest room and private recorder. Releasing the last one never reopens a device. */
  holdBroadcast() {
    this.suspended++;
    this.stopBroadcast();
    return () => {
      this.suspended--;
    };
  }

  holdForClip() {
    if (this.suspended || this.mic.peek() || this.cam.peek() || this.share.peek()) return;
    return this.holdBroadcast();
  }

  private micLease = 0;
  private camLease = 0;
  private shareLease = 0;
  readonly mic = signal(false);
  readonly cam = signal(false);
  readonly share = signal(false);
  private readonly since = { mic: 0, cam: 0, share: 0 };

  /** Count from successful capture. Changing devices or recovering an open mic keeps its original start. */
  private setLive(kind: MediaKind, on: boolean) {
    if (on && !this[kind].peek()) this.since[kind] = Date.now();
    this[kind].value = on;
  }

  startedAt(kind: MediaKind) {
    return this[kind].value ? this.since[kind] : 0;
  }

  readonly camStream = signal<MediaStream | null>(null);
  readonly screenStream = signal<MediaStream | null>(null);
  readonly level = signal(0);
  /**
   * My mic hears a voice right now (the green ring, "กำลังพูด"). Screens read this and not `level`: the level changes with
   * every look at the mic (eight a second), this only when the voice starts or stops, so they are drawn again only then.
   */
  readonly loud = computed(() => this.level.value > 0.08);
  readonly micDevice = signal<string>(storeGet('tw-mic', ''));
  readonly camDevice = signal<string>(storeGet('tw-cam', ''));
  /** Which way the camera we last flipped to looks, for browsers whose track does not say. */
  private facing: 'user' | 'environment' = 'user';
  private switching = false;
  /** ปิด / ปกติ / แรง (see noise-level.ts). */
  readonly noiseLevel = signal<NoiseLevel>(loadNoiseLevel());
  readonly pushToTalk = signal<boolean>(storeGet('tw-ptt', false));
  /** The voice effect ('' for none), kept per device. */
  readonly fx = signal<VoiceFx>(asFx(storeGet('tw-voicefx', '')));
  /** Whether I hear my own processed voice (never kept: it howls without headphones). */
  readonly monitor = signal(false);
  /** The track the mesh sends: `rawTrack`, or the effect's output. */
  micTrack: MediaStreamTrack | null = null;
  /** The microphone capture itself (meter, talking, gate). */
  rawTrack: MediaStreamTrack | null = null;
  readonly micInput = signal<MicInput | null>(null);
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
  /** แรง: a 48 kHz context and the RNNoise node in it, ready before the graph is built (see prepareStrong). */
  private strong: { ctx: AudioContext; node: AudioWorkletNode & { destroy(): void } } | null = null;
  /** Reads the cleaned signal for the level meter while แรง is on. */
  private tap: AnalyserNode | null = null;
  private readonly pttDown = signal(false);
  /** Keep the user's on/off choice while retrying, but do not advertise an audible mic. */
  readonly recovering = signal(false);
  readonly transmitting = computed(
    () => this.mic.value && !this.recovering.value && (!this.pushToTalk.value || this.pttDown.value),
  );
  /** A capture being opened, and whether the mic should be on once it is (clicks can come faster). */
  private opening: Promise<unknown> | null = null;
  /** A disabled replacement awaiting its processor. The previous capture stays live until the handover. */
  private pendingMic: MediaStreamTrack | null = null;
  private wantMic = false;
  /** Looks the mic over while it should be on (see {@link watchMic}). */
  private micWatch: ReturnType<typeof setInterval> | null = null;
  private mutedLooks = 0;
  /** Tries made to get a lost mic back since it last worked, and when the next may start. */
  private micTries = 0;
  private micNextAt = 0;
  private onDevices = () => void this.checkMic();

  /** Whether video is being held back to save data or suit a slow network. */
  get reducedVideo() {
    return this.reduced;
  }

  private reduceVideo() {
    const c = this.connection;
    return this.saveData.peek() || !!c?.saveData || ['slow-2g', '2g', '3g'].includes(c?.effectiveType ?? '');
  }

  private tune(track: MediaStreamTrack | null, screen: boolean) {
    // Browser support varies. Never stop an active call when constraints are rejected.
    void track?.applyConstraints?.(videoConstraints(screen, this.reduced)).catch(() => undefined);
  }

  private updateNetwork = () => {
    const next = this.reduceVideo();
    if (next === this.reduced) return;
    this.reduced = next;
    this.tune(this.camTrack, false);
    this.tune(this.screenTrack, true);
    // The screen's senders follow too.
    if (this.screenTrack) this.onTracks?.();
  };

  constructor() {
    this.connection?.addEventListener?.('change', this.updateNetwork);
  }

  setSaveData(on: boolean) {
    this.saveData.value = on;
    storeSet('tw-save-data', on);
    this.updateNetwork();
  }

  get supported() {
    return !!navigator.mediaDevices?.getUserMedia;
  }

  /** Invalidate pending device prompts as well as any live capture. No device reopens on exit. */
  setAudience(on: boolean) {
    if (this.audience === on) return;
    this.audience = on;
    if (on) this.stopBroadcast();
  }

  /** Mic on or off. Off only mutes; `fresh` forces a new capture (another device or new settings). */
  async setMic(on: boolean, fresh = false) {
    if (on && this.suspended) return;
    if (on && this.audience) return toast('ผู้ชมส่งคำถามได้ที่แท็บเวที');
    this.wantMic = on;
    if (on) trackEvent('media_on', { kind: 'mic' });
    if (!on) {
      // Mute the old device immediately, even while its replacement awaits permission.
      this.gate(false);
      this.setLive('mic', false);
      this.pttDown.value = false;
      this.recovering.value = false;
      this.level.value = 0;
      this.onTracks?.();
      return;
    }
    if (this.opening) return this.opening;
    if (!fresh && this.rawTrack?.readyState === 'live') {
      this.gate(!this.pushToTalk.value || this.pttDown.value);
      this.setLive('mic', true);
      this.onTracks?.();
      return;
    }
    if (!this.supported) {
      this.wantMic = false;
      return toast('ใช้ไมค์ไม่ได้ ลองเปิดเว็บผ่าน HTTPS');
    }
    await this.openMic();
  }

  private async openMic(quiet = false) {
    const pending = this.capture(quiet);
    this.opening = pending;
    try {
      return await pending;
    } finally {
      if (this.opening === pending) this.opening = null;
    }
  }

  private async capture(quiet = false): Promise<boolean> {
    const lease = this.micLease;
    const ask = (deviceId: string) =>
      navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: deviceId ? { exact: deviceId } : undefined,
          echoCancellation: true,
          // แรง does its own cleaning (RNNoise), so the browser's is left off to keep the two from fighting
          noiseSuppression: this.noiseLevel.value === 'normal',
          ...(this.noiseLevel.value === 'strong' ? strongConstraints() : {}),
          autoGainControl: true,
        },
      });
    try {
      let stream: MediaStream;
      try {
        stream = await ask(this.micDevice.value);
      } catch (e) {
        // the chosen mic is gone (unplugged, headset off): the computer's own default is better than silence
        const name = e instanceof DOMException ? e.name : '';
        if (
          lease !== this.micLease ||
          !this.micDevice.value ||
          (name !== 'OverconstrainedError' && name !== 'NotFoundError')
        )
          throw e;
        stream = await ask('');
        if (!quiet && lease === this.micLease) toast('ไม่พบไมค์ที่เลือก จึงใช้ไมค์ของเครื่องแทน');
      }
      if (lease !== this.micLease) {
        for (const track of stream.getAudioTracks()) track.stop();
        return false;
      }
      const track = stream.getAudioTracks()[0];
      if (!track || track.readyState === 'ended') throw new DOMException('No live mic', 'NotReadableError');
      if (this.noiseLevel.value === 'strong') {
        track.enabled = false;
        this.pendingMic = track;
        this.setLive('mic', this.wantMic);
        await this.prepareStrong(lease, track);
        if (lease !== this.micLease) return false; // cancelOpening already stopped this capture
        this.pendingMic = null;
      } else {
        this.dropStrong();
      }
      const previous = this.rawTrack;
      this.rawTrack = track;
      // Mute, unmute and push-to-talk can all change during the download.
      this.setLive('mic', this.wantMic);
      track.enabled = this.wantMic && (!this.pushToTalk.value || this.pttDown.value);
      this.startMeter(stream);
      this.applyFx(track.enabled);
      if (previous && previous !== track && previous.readyState !== 'ended') previous.stop();
      this.watchMic();
      this.recovering.value = false;
      this.micTries = 0;
      return true;
    } catch (e) {
      if (lease !== this.micLease) return false;
      // A revoked permission is final. Only a previously opened, still requested mic retries a transient failure.
      const denied = e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
      if (!quiet || denied) {
        this.wantMic = false;
        this.gate(false);
        this.setLive('mic', false);
        this.recovering.value = false;
        this.pttDown.value = false;
        if (!this.rawTrack) this.unwatchMic();
        toast(explain(e, 'ไมค์'));
      }
      return false;
    }
  }

  /**
   * The mic can be taken away with no word to us: another app (Zoom, Meet, a phone call) grabs the device, a Bluetooth
   * headset switches profile, a device is unplugged. The track then ends (or the system mutes it) and the voice we send
   * is silent for good. So while the mic should be on, look at it: when it has ended, is held muted, or its device
   * is gone, open it again and hand the new track to every link (replaceTrack through `onTracks`).
   */
  private watchMic() {
    const raw = this.rawTrack;
    if (!raw) return;
    raw.addEventListener?.('ended', () => void this.checkMic(raw));
    raw.addEventListener?.('unmute', () => {
      if (raw === this.rawTrack) this.mutedLooks = 0;
    });
    if (this.micWatch) return;
    this.micWatch = setInterval(() => void this.checkMic(), MIC_WATCH_MS);
    navigator.mediaDevices?.addEventListener?.('devicechange', this.onDevices);
  }

  private unwatchMic() {
    if (this.micWatch) clearInterval(this.micWatch);
    this.micWatch = null;
    this.mutedLooks = 0;
    this.micTries = 0;
    this.micNextAt = 0;
    navigator.mediaDevices?.removeEventListener?.('devicechange', this.onDevices);
  }

  /** The system suspends an AudioContext too (iOS interruptions, autoplay): the effect and the meter go quiet with it. */
  resumeAudioContext() {
    for (const ctx of [this.meterCtx, this.strong?.ctx]) {
      if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') void ctx.resume().catch(() => undefined);
    }
  }

  /** One look at the mic: open it again if it is lost. `ended` is the track whose 'ended' event fired, if any. */
  async checkMic(ended?: MediaStreamTrack) {
    if (!this.wantMic || this.opening) return;
    this.resumeAudioContext();
    const raw = this.rawTrack;
    if (ended && ended !== raw) return; // an old track going away after we swapped it
    let lost = !raw || raw.readyState === 'ended' || !!ended;
    if (raw && !lost) {
      this.mutedLooks = raw.muted ? this.mutedLooks + 1 : 0;
      if (this.mutedLooks >= MIC_MUTED_LOOKS) lost = true;
      else if (!(await this.deviceStillThere(raw))) lost = true;
    }
    if (!this.wantMic || this.opening || raw !== this.rawTrack) return;
    if (!lost) {
      this.micTries = 0;
      return;
    }
    await this.recoverMic();
  }

  private async recoverMic() {
    if (Date.now() < this.micNextAt) return;
    this.recovering.value = true;
    const wait = MIC_RETRY_MS[Math.min(this.micTries, MIC_RETRY_MS.length - 1)]!;
    this.micNextAt = Date.now() + wait;
    this.micTries++;
    this.mutedLooks = 0;
    this.rawTrack?.stop();
    this.rawTrack = null;
    this.micTrack?.stop();
    this.micTrack = null;
    this.stopMeter();
    this.dropFx();
    const lease = this.micLease;
    const ok = await this.openMic(true);
    if (lease !== this.micLease) return;
    if (ok) {
      this.micNextAt = Date.now() + 1000; // a mic that keeps being taken away is not grabbed back in a tight loop
      return;
    }
    if (this.wantMic && this.micTries > MIC_RETRY_MS.length) {
      this.releaseMic();
      toast('ต่อไมค์ไม่ได้ ปิดแอปอื่นที่ใช้ไมค์แล้วลองเปิดไมค์อีกครั้ง');
      return;
    }
    if (this.wantMic && this.micTries === 3) toast('ไมค์หลุด กำลังลองต่อใหม่');
    this.onTracks?.();
  }

  /** False when the device the live track captures from is no longer listed (unplugged); true when unknown. */
  private async deviceStillThere(raw: MediaStreamTrack): Promise<boolean> {
    try {
      const id = raw.getSettings?.().deviceId;
      if (!id || !navigator.mediaDevices?.enumerateDevices) return true;
      const list = await navigator.mediaDevices.enumerateDevices();
      // before the page may see device ids the list holds empty ids: nothing to compare
      if (!list.some((d) => d.kind === 'audioinput' && d.deviceId)) return true;
      return list.some((d) => d.kind === 'audioinput' && d.deviceId === id);
    } catch {
      return true;
    }
  }

  async setCam(on: boolean) {
    if (on && this.suspended) return;
    if (on && this.audience) return toast('ผู้ชมส่งคำถามได้ที่แท็บเวที');
    const lease = ++this.camLease;
    if (on) trackEvent('media_on', { kind: 'camera' });
    if (!on) {
      this.camTrack?.stop();
      this.camTrack = null;
      this.setLive('cam', false);
      this.camStream.value = null;
      this.onTracks?.();
      return;
    }
    if (!this.supported) return toast('ใช้กล้องไม่ได้ ลองเปิดเว็บผ่าน HTTPS');
    try {
      const reduced = this.reduced;
      const id = this.camDevice.value;
      let stream: MediaStream;
      try {
        stream = await this.askCam(id ? { deviceId: { exact: id } } : {}, reduced);
      } catch (e) {
        // the chosen camera is gone (unplugged, or a phone that renamed its cameras): use the device's own
        const name = e instanceof DOMException ? e.name : '';
        if (lease !== this.camLease || !id || (name !== 'OverconstrainedError' && name !== 'NotFoundError')) throw e;
        stream = await this.askCam({}, reduced);
      }
      this.adoptCam(stream, lease, reduced);
    } catch (e) {
      if (lease === this.camLease) toast(explain(e, 'กล้อง'));
    }
  }

  private askCam(which: MediaTrackConstraints, reduced: boolean) {
    return navigator.mediaDevices.getUserMedia({ video: { ...which, ...videoConstraints(false, reduced) } });
  }

  /** Send this capture from now on, unless the camera was switched off or asked for again meanwhile. */
  private adoptCam(stream: MediaStream, lease: number, reduced: boolean): boolean {
    if (lease !== this.camLease) {
      for (const track of stream.getVideoTracks()) track.stop();
      return false;
    }
    this.camTrack?.stop();
    this.camTrack = stream.getVideoTracks()[0] ?? null;
    if (reduced !== this.reduced) this.tune(this.camTrack, false);
    const track = this.camTrack;
    track?.addEventListener('ended', () => {
      if (this.camTrack === track) void this.setCam(false);
    });
    this.setLive('cam', !!this.camTrack);
    this.camStream.value = stream;
    this.onTracks?.();
    return true;
  }

  /** The id of the camera in use, or '' when the browser does not say. */
  get camId() {
    return this.camTrack?.getSettings?.().deviceId ?? '';
  }

  /**
   * Another camera in place of the live one. The old capture stops first: many phones cannot hold two cameras open.
   * The links keep the old sender until the new track replaces it, so the call goes on. A camera that will not open
   * brings the previous one back.
   */
  private async switchCam(which: MediaTrackConstraints): Promise<boolean> {
    if (this.switching) return false;
    this.switching = true;
    const back = this.camId;
    const lease = ++this.camLease;
    const reduced = this.reduced;
    try {
      this.camTrack?.stop();
      try {
        return this.adoptCam(await this.askCam(which, reduced), lease, reduced);
      } catch {
        if (lease !== this.camLease) return false;
        toast('สลับกล้องไม่สำเร็จ');
        try {
          this.adoptCam(await this.askCam(back ? { deviceId: { exact: back } } : {}, reduced), lease, reduced);
        } catch (e) {
          if (lease === this.camLease) {
            toast(explain(e, 'กล้อง'));
            void this.setCam(false);
          }
        }
        return false;
      }
    } finally {
      this.switching = false;
    }
  }

  private keepCam(id: string) {
    this.camDevice.value = id;
    storeSet('tw-cam', id);
  }

  /** Front to back and back again, on a phone or tablet. */
  async flipCam() {
    if (!this.cam.peek()) return;
    const now = this.camTrack?.getSettings?.().facingMode ?? this.facing;
    const next = now === 'environment' ? 'user' : 'environment';
    if (!(await this.switchCam({ facingMode: { exact: next } }))) return;
    this.facing = next;
    this.keepCam(this.camId);
  }

  async setShare(on: boolean) {
    if (on && this.suspended) return;
    if (on && this.audience) return toast('ผู้ชมส่งคำถามได้ที่แท็บเวที');
    const lease = ++this.shareLease;
    if (!on) {
      this.screenTrack?.stop();
      this.screenTrack = null;
      this.setLive('share', false);
      this.screenStream.value = null;
      this.onTracks?.();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) return toast('เบราว์เซอร์นี้แชร์จอไม่ได้');
    try {
      const reduced = this.reduced;
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: videoConstraints(true, reduced),
        audio: false,
      });
      if (lease !== this.shareLease) {
        for (const track of stream.getVideoTracks()) track.stop();
        return;
      }
      trackEvent('media_on', { kind: 'screen' });
      this.screenTrack?.stop();
      this.screenTrack = stream.getVideoTracks()[0] ?? null;
      if (reduced !== this.reduced) this.tune(this.screenTrack, true);
      const track = this.screenTrack;
      if (track) {
        track.contentHint = 'detail';
        track.addEventListener('ended', () => {
          if (this.screenTrack === track) void this.setShare(false);
        });
      }
      this.setLive('share', !!this.screenTrack);
      this.screenStream.value = stream;
      this.onTracks?.();
    } catch (e) {
      if (lease !== this.shareLease) return;
      if (!(e instanceof DOMException && e.name === 'NotAllowedError')) toast(explain(e, 'การแชร์จอ'));
    }
  }

  /** Back on screen: if the mic should be on but the system took it away (phones do), open it again. */
  async refreshMic() {
    if (!this.wantMic || this.opening) return;
    this.resumeAudioContext();
    if (this.rawTrack?.readyState === 'live' && !this.rawTrack.muted) return;
    // Focus and visibility events often arrive together. Share the same retry budget as the device watcher.
    await this.recoverMic();
  }

  private cancelOpening() {
    this.micLease++;
    this.opening = null;
    this.pendingMic?.stop();
    this.pendingMic = null;
  }

  /** Let go of the microphone for real: the capture stops and the browser's recording indicator goes away. */
  releaseMic() {
    this.cancelOpening();
    this.wantMic = false;
    this.unwatchMic();
    this.rawTrack?.stop();
    this.rawTrack = null;
    this.micTrack?.stop();
    this.micTrack = null;
    this.dropFx();
    this.monitor.value = false;
    this.setLive('mic', false);
    this.recovering.value = false;
    this.pttDown.value = false;
    this.stopMeter();
    this.onTracks?.();
  }

  /** Push-to-talk: hold Space. */
  talk(down: boolean) {
    this.pttDown.value = down && this.pushToTalk.value && this.wantMic;
    if (this.pushToTalk.value) this.gate(this.transmitting.peek());
  }

  setPushToTalk(on: boolean) {
    this.pushToTalk.value = on;
    storeSet('tw-ptt', on);
    this.pttDown.value = false;
    this.gate(this.transmitting.peek());
  }

  async setNoiseLevel(level: NoiseLevel) {
    if (level === this.noiseLevel.value) return;
    this.noiseLevel.value = level;
    saveNoiseLevel(level);
    await this.refreshMicSettings();
  }

  async chooseMic(id: string) {
    this.micDevice.value = id;
    storeSet('tw-mic', id);
    await this.refreshMicSettings();
  }

  private async refreshMicSettings() {
    // A previous permission request or model load must never replace a newer choice.
    if (this.opening) this.cancelOpening();
    if (this.wantMic) await this.setMic(true, true);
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
    if (on && !this.rawTrack) return toast('เปิดไมค์ก่อนลองฟังเสียงตัวเอง');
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

  /** An interrupted or suspended context (a call, the phone locked) is resumed as soon as it says so, while the mic is on. */
  private watchCtx(ctx: AudioContext) {
    ctx.addEventListener?.('statechange', () => {
      if (this.wantMic) this.resumeAudioContext();
    });
    return ctx;
  }

  /** The one AudioContext (meter, effect, monitor); null where the browser has none. */
  private audioCtx(): AudioContext | null {
    try {
      this.meterCtx ??= this.watchCtx(new AudioContext());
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
    // A change to monitoring or effects must not send the unfiltered capture while the model loads.
    if (this.noiseLevel.value === 'strong' && !this.strong) return;
    const raw = this.rawTrack;
    const old = this.fxGraph;
    const oldSent = this.micTrack;
    this.fxGraph = null;
    let sent = raw;
    const strong = this.noiseLevel.value === 'strong' ? this.strong : null;
    this.tap = null;
    if (raw && (this.fx.value || this.monitor.value || strong)) {
      try {
        const ctx = strong?.ctx ?? this.audioCtx();
        if (!ctx?.createMediaStreamDestination) throw new Error('no audio graph');
        void ctx.resume().catch(() => undefined);
        const src = ctx.createMediaStreamSource(new MediaStream([raw]));
        if (strong) {
          strong.node.disconnect();
          src.connect(strong.node);
        }
        const graph = buildFx(ctx, strong ? strong.node : src, this.fx.value);
        if (strong) {
          this.tap = ctx.createAnalyser();
          this.tap.fftSize = 512;
          graph.output.connect(this.tap);
        }
        let dest: MediaStreamAudioDestinationNode | null = null;
        if (this.fx.value || strong) {
          dest = ctx.createMediaStreamDestination();
          graph.output.connect(dest);
          sent = dest.stream.getAudioTracks()[0] ?? raw;
        }
        if (this.monitor.value) graph.output.connect(ctx.destination);
        this.fxGraph = { graph, src, dest };
      } catch {
        if (strong) this.fallbackNoise();
        this.fx.value = '';
        this.monitor.value = false;
        this.tap = null;
        storeSet('tw-voicefx', '');
        if (!strong) toast('เครื่องนี้เปลี่ยนเสียงไม่ได้ จึงใช้เสียงปกติ');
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

  /**
   * แรง needs its worklet and wasm loaded (only now, the first time) and a 48 kHz context. If that fails the level
   * goes back to ปกติ with a short toast, and the mic that is already open keeps working as it is.
   */
  private async prepareStrong(lease: number, track: MediaStreamTrack) {
    if (this.strong) return;
    try {
      const ctx = this.watchCtx(new AudioContext({ sampleRate: 48000 }));
      void ctx.resume().catch(() => undefined);
      // Bound the whole startup, including the dynamic import and addModule (neither accepts an AbortSignal).
      const pending = import('./noise-strong').then(({ createRnnoise }) => createRnnoise(ctx));
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const timeout = new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('RNNoise startup timed out')), 12000);
        });
        const node = await Promise.race([pending, timeout]);
        if (lease !== this.micLease) {
          node.destroy();
          void ctx.close().catch(() => undefined);
          return;
        }
        this.strong = { ctx, node };
        node.addEventListener?.('processorerror', () => {
          if (this.strong?.node !== node) return;
          this.fallbackNoise();
          this.applyFx(this.transmitting.peek());
        });
      } catch (e) {
        // A delayed processor may still finish after the deadline. Never connect or leak it.
        void pending.then((node) => node.destroy()).catch(() => undefined);
        void ctx.close().catch(() => undefined);
        throw e;
      } finally {
        clearTimeout(timer);
      }
    } catch {
      if (lease === this.micLease) this.fallbackNoise(track);
    }
  }

  private fallbackNoise(track = this.rawTrack) {
    this.dropStrong();
    this.noiseLevel.value = 'normal';
    saveNoiseLevel('normal');
    // The original capture explicitly disabled browser suppression. Restore it without
    // reopening a muted mic or triggering a second browser permission prompt.
    void track
      ?.applyConstraints?.({
        echoCancellation: true,
        autoGainControl: true,
        noiseSuppression: true,
      })
      .catch(() => undefined);
    toast('ใช้โหมด “แรง” ไม่ได้ จึงตัดเสียงรบกวนแบบปกติ');
  }

  private dropStrong() {
    const s = this.strong;
    this.strong = null;
    if (!s) return;
    s.node.destroy();
    void s.ctx.close().catch(() => undefined);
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
    this.tap = null;
    this.dropStrong();
  }

  async chooseCam(id: string) {
    if (this.cam.peek() && !(await this.switchCam(id ? { deviceId: { exact: id } } : {}))) return;
    this.keepCam(id);
  }

  async devices(): Promise<MediaDeviceInfo[]> {
    try {
      return await navigator.mediaDevices.enumerateDevices();
    } catch {
      return [];
    }
  }

  /** Never let a delayed permission grant open a new device for a different room. */
  cancelInactive() {
    if (!this.mic.peek()) this.releaseMic();
    if (!this.cam.peek()) void this.setCam(false);
    if (!this.share.peek()) void this.setShare(false);
  }

  /** Revoke pending requests and release every capture without disposing the house session. */
  stopBroadcast() {
    batch(() => {
      this.releaseMic();
      void this.setCam(false);
      void this.setShare(false);
    });
  }

  stopAll() {
    this.connection?.removeEventListener?.('change', this.updateNetwork);
    this.stopBroadcast();
    void this.meterCtx?.close().catch(() => undefined);
    this.meterCtx = null;
  }

  private startMeter(stream: MediaStream) {
    this.stopMeter();
    try {
      this.meterCtx ??= this.watchCtx(new AudioContext());
      const ctx = this.meterCtx;
      const an = ctx.createAnalyser();
      an.fftSize = 512;
      const src = ctx.createMediaStreamSource(stream);
      src.connect(an);
      const buf = new Uint8Array(an.fftSize);
      const timer = setInterval(() => {
        (this.tap ?? an).getByteTimeDomainData(buf);
        let peak = 0;
        for (const b of buf) peak = Math.max(peak, Math.abs(b - 128));
        this.level.value = this.rawTrack?.enabled ? Math.min(1, peak / 64) : 0;
      }, 120);
      this.meter = { timer, src };
      if (this.rawTrack) this.micInput.value = { track: this.rawTrack, context: ctx, source: src };
    } catch {
      // metering is optional
    }
  }

  private stopMeter() {
    if (!this.meter) return;
    this.micInput.value = null;
    clearInterval(this.meter.timer);
    this.meter.src.disconnect();
    this.meter = null;
    this.level.value = 0;
  }
}
