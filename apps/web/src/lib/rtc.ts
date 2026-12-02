import { signal } from '@preact/signals';
import type { RtcSignal } from '@tangwong/protocol';
import type { HouseSession } from './house';
import type { LocalMedia } from './media';

const DEFAULT_ICE: RTCIceServer[] = [{ urls: 'stun:stun.cloudflare.com:3478' }];
/** Transceiver order is fixed by the offerer: 0 = mic, 1 = camera, 2 = screen. */
const KINDS = ['audio', 'video', 'video'] as const;

interface Link {
  sid: number;
  pc: RTCPeerConnection;
  offerer: boolean;
  pendingIce: RTCIceCandidateInit[];
  audio: HTMLAudioElement;
}

export interface RemoteMedia {
  cam: MediaStream | null;
  screen: MediaStream | null;
  connected: boolean;
}

/**
 * Peer-to-peer voice, camera and screen between people who can hear each other (or share the house call).
 * Full mesh, which suits small friend groups; the lower session id always offers, so there is no glare.
 * Tracks are swapped with replaceTrack on three fixed transceivers, so toggling media never renegotiates.
 * Privacy: offers from people we cannot hear are ignored, so nobody can listen in from across the house.
 */
export class Mesh {
  readonly remote = signal<Map<number, RemoteMedia>>(new Map());
  /** Peers whose voice is audible right now (only measured while {@link watchLevels} is on). */
  readonly speaking = signal<ReadonlySet<number>>(new Set());
  private levelTimer: ReturnType<typeof setInterval> | null = null;
  private links = new Map<number, Link>();
  private allowed = new Set<number>();
  private hiSent = new Map<number, number>();
  /** The signals not handled yet, in order (see the constructor). */
  private signals: Promise<void> = Promise.resolve();
  private host: HTMLElement;
  private muted = false;
  private talkers = new Set<number>();
  /** Replaced with TURN-capable servers from the API when the house has them. */
  iceServers: RTCIceServer[] = DEFAULT_ICE;

  constructor(
    private house: HouseSession,
    private media: LocalMedia,
  ) {
    // One signal at a time, in order. Handled side by side, two answers in a row both passed the "is our offer
    // out?" check before either was applied, and the second threw "Called in wrong state: stable".
    house.onRtc = (from, data) => {
      this.signals = this.signals.then(() => this.onSignal(from, data)).catch((e) => console.warn('rtc signal', e));
    };
    house.onLeave = (sid) => this.drop(sid, false);
    media.onTracks = () => this.syncTracks();
    this.host = document.createElement('div');
    this.host.className = 'rtc-audio';
    this.host.hidden = true;
    document.body.append(this.host);
  }

  get mySid() {
    return this.house.sid.value;
  }

  /** Called by the world a few times per second with who should be connected and who may connect. */
  update(wanted: Set<number>, allowed: Set<number>) {
    this.allowed = allowed;
    for (const sid of wanted) if (!this.links.has(sid)) this.open(sid);
    for (const sid of [...this.links.keys()]) if (!allowed.has(sid)) this.drop(sid, true);
  }

  setVolume(sid: number, v: number) {
    const l = this.links.get(sid);
    if (l) l.audio.volume = Math.max(0, Math.min(1, v));
  }

  /** Deafen: mute every incoming voice, except the people I am in a talk with (see {@link setTalkers}). */
  setDeafened(on: boolean) {
    this.muted = on;
    this.applyMute();
  }

  get deafened() {
    return this.muted;
  }

  /** My one-to-one / group talk partners: they stay audible even in focus mode. Called by the world's voice pass. */
  setTalkers(sids: ReadonlySet<number>) {
    if (sids.size === this.talkers.size && [...sids].every((s) => this.talkers.has(s))) return;
    this.talkers = new Set(sids);
    this.applyMute();
  }

  private applyMute() {
    for (const l of this.links.values()) l.audio.muted = this.muted && !this.talkers.has(l.sid);
  }

  /** Autoplay may be blocked until the user interacts; call this from a click. */
  resumeAudio() {
    for (const l of this.links.values()) void l.audio.play().catch(() => undefined);
  }

  closeAll() {
    this.watchLevels(false);
    for (const sid of [...this.links.keys()]) this.drop(sid, true);
    this.host.remove();
  }

  /** Measure incoming voice levels a few times a second, for "who is talking" rings. Off when nobody looks. */
  watchLevels(on: boolean) {
    if (on && !this.levelTimer) this.levelTimer = setInterval(() => this.pollLevels(), 300);
    if (!on && this.levelTimer) {
      clearInterval(this.levelTimer);
      this.levelTimer = null;
      this.speaking.value = new Set();
    }
  }

  private pollLevels() {
    const now = new Set<number>();
    for (const l of this.links.values()) {
      const rx = l.pc.getTransceivers()[0]?.receiver;
      try {
        // RTP contributing sources carry the latest audio level (0..1) without a stats round trip
        const level = rx?.getSynchronizationSources?.()[0]?.audioLevel ?? 0;
        if (level > 0.03) now.add(l.sid);
      } catch {
        // not supported: no rings
      }
    }
    const prev = this.speaking.value;
    if (now.size !== prev.size || [...now].some((s) => !prev.has(s))) this.speaking.value = now;
  }

  private open(sid: number) {
    if (this.mySid && this.mySid < sid) this.create(sid, true);
    else {
      const last = this.hiSent.get(sid) ?? 0;
      if (Date.now() - last < 4000) return;
      this.hiSent.set(sid, Date.now());
      this.house.send({ t: 'rtc', to: sid, data: { kind: 'hi' } });
    }
  }

  private create(sid: number, offerer: boolean): Link {
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    const audio = new Audio();
    audio.autoplay = true;
    audio.muted = this.muted && !this.talkers.has(sid);
    this.host.append(audio);
    const link: Link = { sid, pc, offerer, pendingIce: [], audio };
    this.links.set(sid, link);
    this.setRemote(sid, { cam: null, screen: null, connected: false });

    pc.onicecandidate = (e) =>
      this.house.send({
        t: 'rtc',
        to: sid,
        data: { kind: 'ice', candidate: e.candidate ? (e.candidate.toJSON() as never) : null },
      });
    pc.ontrack = (e) => {
      const i = pc.getTransceivers().indexOf(e.transceiver);
      const stream = new MediaStream([e.track]);
      if (i === 0) {
        audio.srcObject = stream;
        void audio.play().catch(() => undefined);
      } else if (i === 1) this.setRemote(sid, { cam: stream });
      else if (i === 2) this.setRemote(sid, { screen: stream });
    };
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      this.setRemote(sid, { connected: st === 'connected' });
      if (st === 'failed' && offerer) pc.restartIce();
    };
    if (offerer) {
      for (const kind of KINDS) pc.addTransceiver(kind, { direction: 'sendrecv' });
      pc.onnegotiationneeded = async () => {
        try {
          await pc.setLocalDescription();
          const d = pc.localDescription;
          if (d) this.house.send({ t: 'rtc', to: sid, data: { kind: 'sdp', type: 'offer', sdp: d.sdp } });
        } catch {
          // a newer negotiation will follow
        }
      };
      this.syncLink(link);
    }
    return link;
  }

  private async onSignal(from: number, data: RtcSignal) {
    const ok = this.allowed.has(from);
    let link = this.links.get(from);
    switch (data.kind) {
      case 'hi':
        if (!ok || this.mySid >= from) return;
        // "Please call me" means the peer holds no link to us. If ours never connected, its offer was lost
        // (e.g. it arrived before they let us in, as when two people step into a private room together): start over.
        if (link) {
          if (!link.offerer || link.pc.connectionState === 'connected') return;
          this.drop(from, false);
        }
        this.create(from, true);
        return;
      case 'bye':
        this.drop(from, false);
        return;
      case 'sdp':
        if (data.type === 'offer') {
          if (!ok) return;
          if (link?.offerer) return; // the lower id offers; ignore a stray offer
          link ??= this.create(from, false);
          await link.pc.setRemoteDescription({ type: 'offer', sdp: data.sdp });
          for (const t of link.pc.getTransceivers()) t.direction = 'sendrecv';
          this.syncLink(link);
          await link.pc.setLocalDescription();
          const d = link.pc.localDescription;
          if (d) this.house.send({ t: 'rtc', to: from, data: { kind: 'sdp', type: 'answer', sdp: d.sdp } });
        } else if (link?.offerer) {
          // a late or repeated answer (the offer was restarted meanwhile) has nothing to answer: ignore it
          if (link.pc.signalingState !== 'have-local-offer') return;
          await link.pc.setRemoteDescription({ type: 'answer', sdp: data.sdp });
        } else return;
        for (const c of link.pendingIce.splice(0)) await link.pc.addIceCandidate(c).catch(() => undefined);
        return;
      case 'ice':
        if (!link) return;
        if (!data.candidate) return;
        if (link.pc.remoteDescription)
          await link.pc.addIceCandidate(data.candidate as RTCIceCandidateInit).catch(() => undefined);
        else link.pendingIce.push(data.candidate as RTCIceCandidateInit);
        return;
    }
  }

  private syncTracks() {
    for (const l of this.links.values()) this.syncLink(l);
  }

  private syncLink(l: Link) {
    const tx = l.pc.getTransceivers();
    const tracks = [this.media.micTrack, this.media.camTrack, this.media.screenTrack];
    tx.forEach((t, i) => {
      if (i < 3 && t.sender.track !== tracks[i]) void t.sender.replaceTrack(tracks[i] ?? null).catch(() => undefined);
    });
  }

  private drop(sid: number, notify: boolean) {
    const l = this.links.get(sid);
    if (!l) return;
    this.links.delete(sid);
    if (notify) this.house.send({ t: 'rtc', to: sid, data: { kind: 'bye' } });
    l.pc.close();
    l.audio.srcObject = null;
    l.audio.remove();
    const next = new Map(this.remote.value);
    next.delete(sid);
    this.remote.value = next;
  }

  private setRemote(sid: number, patch: Partial<RemoteMedia>) {
    const next = new Map(this.remote.value);
    next.set(sid, { ...(next.get(sid) ?? { cam: null, screen: null, connected: false }), ...patch });
    this.remote.value = next;
  }
}
