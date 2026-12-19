import { signal } from '@preact/signals';
import type { RtcSignal } from '@tangwong/protocol';
import type { HouseSession } from './house';
import type { LocalMedia } from './media';
import { sampleVoice } from './quality';
import { SfuClient, type SfuMedia } from './sfu';
import { meshKinds, trafficSince } from './traffic';
import { voiceStats } from './voice-stats';
import { voiceLog } from './voicecheck';

const DEFAULT_ICE: RTCIceServer[] = [{ urls: 'stun:stun.cloudflare.com:3478' }];
/** Transceiver order is fixed by the offerer: 0 = mic, 1 = camera, 2 = screen. */
const KINDS = ['audio', 'video', 'video'] as const;
/** A link that dropped ("disconnected") and has not come back by itself after this long is rebuilt. */
export const RECOVER_MS = 4000;
/** At most one rebuild per peer this often, so a peer we cannot reach is not called in a tight loop. */
const REBUILD_GAP_MS = 5000;
/**
 * A link that is still not "connected" this long after it was created is treated like a down one (rebuilt by the
 * offerer, asked for by the answerer). Each further attempt for the same peer waits longer, so it never loops.
 */
export const CONNECT_MS = [4000, 8000, 15000] as const;

/** How often {@link Mesh.heal} looks for a paused voice or a sender that lost its track. */
const HEAL_MS = 5000;
/** How often the media bytes since the last report go to the house (it keeps one a minute per tab). */
export const NET_MS = 60_000;

const newGen = () => 1 + Math.floor(Math.random() * 0x7ffffffe);

/** The DTLS fingerprint in an SDP: a new one means the offer comes from a new connection, not the one we hold. */
const fingerprint = (sdp: string | undefined) => sdp?.match(/^a=fingerprint:(.+)$/m)?.[1]?.trim() ?? '';

/** A signal that names another generation than the link we hold belongs to a connection that is gone. */
const stale = (link: Link, gen: number | undefined) => gen !== undefined && link.gen !== gen;
const genOf = (link: Link) => (link.gen === undefined ? {} : { gen: link.gen });

interface Link {
  sfu?: SfuMedia;
  sid: number;
  pc: RTCPeerConnection;
  offerer: boolean;
  pendingIce: RTCIceCandidateInit[];
  audio: HTMLAudioElement;
  /** Generation of this connection, chosen by the offerer and carried on every signal (undefined: an old peer). */
  gen?: number;
  /** Fires when the link is still not connected a while after it was created (see {@link CONNECT_MS}). */
  connectTimer?: ReturnType<typeof setTimeout>;
  /** Set while the link is down and a rebuild is waiting (see {@link Mesh.watchDown}). */
  downTimer?: ReturnType<typeof setTimeout>;
  /** A read of the receiver's stats is under way (the next look waits for it), and the id of its inbound audio entry. */
  reading?: boolean;
  inboundId?: string;
  /** Since when the house says their mic is off, when they were last looked at meanwhile, and whether sound came all the same. */
  mutedAt?: number;
  mutedLook?: number;
  heardMuted?: boolean;
}

/** A peer stays "talking" this long after the last loud sample (voice comes in bursts; the ring should not blink). */
const SPEAK_HOLD_MS = 700;
/** Louder than this (0..1) counts as a voice. */
const LOUD_LEVEL = 0.03;
/** How often incoming voice levels are looked at, and how often of those the (costly, synchronous) packet level too. */
const LEVEL_POLL_MS = 100;
const PACKET_LOOK_MS = 450;
/**
 * Someone whose mic is off sends silence, and a stats read ten times a second per such link is not free. Once the house
 * has said "mic off" for MUTED_GRACE_MS (the end of their last words is still arriving until then) they are looked at
 * only every MUTED_LOOK_MS. That look is kept because the house's word can be out of date (a mic turned on from the
 * mini window while their tab is hidden reaches us late): sound heard then puts them back on the normal pace.
 */
const MUTED_GRACE_MS = 1500;
const MUTED_LOOK_MS = 1000;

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
  private sampleAt = 0;
  private sampleIndex = 0;
  private netAt = 0;
  private lastHiddenPoll = 0;
  private lastPacketLook = 0;
  /** When each peer last measured loud, so a short pause between words does not flicker the ring. */
  private loudAt = new Map<number, number>();
  /** The receiver's total audio energy at the last look, to see what arrived since. */
  private energy = new Map<number, { at: number; value: number }>();
  readonly sfu: SfuClient;
  private forwarded = new Map<number, Link>();
  private links = new Map<number, Link>();
  private *allLinks() {
    yield* this.links.values();
    yield* this.forwarded.values();
  }
  private lastForwardedPoll = 0;
  private pollingForwarded = false;
  private allowed = new Set<number>();
  private hiSent = new Map<number, number>();
  private rebuiltAt = new Map<number, number>();
  /** Links made for a peer since one last connected: picks the {@link CONNECT_MS} wait. */
  private attempts = new Map<number, number>();
  /** The signals not handled yet, in order (see the constructor). */
  private signals: Promise<void> = Promise.resolve();
  private host: HTMLElement;
  private healTimer: ReturnType<typeof setInterval> | null = null;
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
    this.sfu = new SfuClient(
      house,
      media,
      () => this.iceServers,
      (sid, streams) => this.receive(sid, streams),
    );
    house.onRtc = (from, data) => {
      this.signals = this.signals.then(() => this.onSignal(from, data)).catch((e) => console.warn('rtc signal', e));
    };
    house.onLeave = (sid) => {
      // An offer queued behind a previous negotiation can outlive the peer.
      if (this.allowed.has(sid)) {
        this.allowed = new Set(this.allowed);
        this.allowed.delete(sid);
      }
      this.drop(sid, false);
      this.receive(sid, null);
      this.attempts.delete(sid);
      this.hiSent.delete(sid);
      this.rebuiltAt.delete(sid);
    };
    house.onReset = () => this.reset();
    media.onTracks = () => {
      this.syncTracks();
      this.sfu.refresh();
    };
    this.host = document.createElement('div');
    this.host.className = 'rtc-audio';
    this.host.hidden = true;
    document.body.append(this.host);
    // a quiet look every few seconds (also in a hidden tab, where it is merely slower): see heal()
    this.healTimer = setInterval(() => this.heal(), HEAL_MS);
  }

  /** The people I hold a link to (wanted or not), so the cap can keep the links that already work. */
  linked(): ReadonlySet<number> {
    return new Set(this.links.keys());
  }

  /**
   * Things that go wrong without any event telling us: the system paused an <audio> (a call, another app took the
   * speakers, a phone locked), or a replaceTrack failed once and the sender still holds an old track.
   * Both are put right here, quietly.
   */
  heal() {
    if (this.house.quality && !document.hidden && Date.now() >= this.sampleAt) {
      this.sampleAt = Date.now() + 60000;
      const links = [...this.allLinks()].filter(
        (l) => l.pc.connectionState === 'connected' && !l.audio.muted && l.audio.volume > 0,
      );
      const chosen = links.length ? links[this.sampleIndex++ % links.length] : undefined;
      if (chosen) void sampleVoice(chosen.pc, !!chosen.sfu);
    }
    // traffic goes on in a hidden tab as well, so it is counted there too
    if (this.house.net && Date.now() >= this.netAt) {
      this.netAt = Date.now() + NET_MS;
      void this.reportTraffic();
    }
    for (const l of this.allLinks()) {
      if (l.audio.srcObject && l.audio.paused) void l.audio.play().catch(() => undefined);
      if (!l.sfu) this.syncLink(l);
    }
  }

  /** The media bytes of every direct link and the SFU since the last report, as one `net` message (ADR 0028). */
  private async reportTraffic() {
    const direct = [...this.links.values()].filter((l) => !l.sfu).map((l) => l.pc);
    const parts = [...direct.map((pc) => ({ pc, sfu: false, kinds: meshKinds(pc) })), ...this.sfu.trafficParts()];
    if (!parts.length) return;
    const report = await trafficSince(parts);
    if (Object.keys(report).length) this.house.send({ t: 'net', ...report });
  }

  /** One line per peer for the "voice check" readout: link state, bytes and sound received, playback state. */
  async check(): Promise<
    {
      sid: number;
      offerer?: boolean;
      state: string;
      ice: string;
      path: string;
      bytes: number;
      energy: number;
      paused: boolean;
      muted: boolean;
      volume: number;
      sending: string;
      rxTrack?: string;
    }[]
  > {
    const out = [];
    const stats = new Map<RTCPeerConnection, Awaited<ReturnType<typeof voiceStats>>>();
    for (const l of this.allLinks()) {
      const snapshot = stats.get(l.pc) ?? (await voiceStats(l.pc));
      stats.set(l.pc, snapshot);
      const mic = l.sfu ? l.sfu.mic?.transceiver : l.pc.getTransceivers()[0];
      const { bytes, energy } = snapshot.audio(mic) ?? { bytes: 0, energy: 0 };
      const tr = l.sfu ? this.media.micTrack : l.pc.getTransceivers()[0]?.sender.track;
      const rx = mic?.receiver.track;
      const rxTrack = rx ? `${rx.readyState}${rx.enabled ? '' : ',off'}${rx.muted ? ',MUTED' : ''}` : 'none';
      out.push({
        sid: l.sid,
        offerer: l.sfu ? undefined : l.offerer,
        state: (l.sfu ? 'SFU ' : '') + l.pc.connectionState,
        ice: l.pc.iceConnectionState ?? '',
        path: snapshot.path,
        bytes,
        energy: Math.round(energy * 1000) / 1000,
        paused: l.audio.paused,
        muted: l.audio.muted,
        volume: l.audio.volume,
        sending: tr ? `${tr.readyState}${tr.enabled ? '' : ',off'}${tr.muted ? ',muted' : ''}` : 'none',
        rxTrack,
      });
    }
    return out;
  }

  get mySid() {
    return this.house.sid.value;
  }

  /** Called by the world a few times per second with who should be connected and who may connect. */
  update(wanted: Set<number>, allowed: Set<number>) {
    this.allowed = allowed;
    for (const sid of wanted) if (!this.links.has(sid)) this.open(sid);
    for (const sid of [...this.links.keys()])
      if (!allowed.has(sid)) {
        this.drop(sid, true);
        this.attempts.delete(sid);
      }
  }

  setVolume(sid: number, v: number) {
    const l = this.links.get(sid) ?? this.forwarded.get(sid);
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
    for (const l of this.allLinks()) l.audio.muted = this.muted && !this.talkers.has(l.sid);
  }

  /**
   * Autoplay may be blocked until the user interacts; call this from a click.
   * Pass `rebind = true` after returning from a frozen mobile/tablet background so iOS WebKit re-attaches
   * existing MediaStream `<audio>` elements to the active audio session.
   */
  resumeAudio(rebind = false) {
    voiceLog(`resumeAudio rebind=${rebind ? 1 : 0} links=${this.links.size} sfu=${this.forwarded.size}`);
    for (const l of this.allLinks()) {
      if (rebind && l.audio.srcObject) {
        const src = l.audio.srcObject;
        l.audio.srcObject = null;
        l.audio.srcObject = src;
      }
      void l.audio.play().catch((err: unknown) => {
        voiceLog(`play err #${l.sid} ${err instanceof Error ? err.name : String(err)}`);
      });
    }
  }

  /** Drop stale P2P links after our WebSocket reconnected with a new sid (peers already dropped our old sid on leave). */
  reset() {
    voiceLog(`mesh reset links=${this.links.size} mySid=${this.mySid}`);
    for (const sid of [...this.links.keys()]) this.drop(sid, false);
    this.attempts.clear();
    this.hiSent.clear();
    this.rebuiltAt.clear();
  }

  closeAll() {
    this.allowed = new Set();
    this.house.onRtc = undefined;
    this.house.onLeave = undefined;
    this.house.onReset = undefined;
    this.media.onTracks = undefined;
    this.house.onSfu = undefined;
    this.sfu.stop();
    this.watchLevels(false);
    if (this.healTimer) clearInterval(this.healTimer);
    this.healTimer = null;
    for (const sid of [...this.links.keys()]) this.drop(sid, true);
    this.host.remove();
  }

  /** Measure incoming voice levels a few times a second, for "who is talking" rings. Off when nobody looks. */
  watchLevels(on: boolean) {
    if (on && !this.levelTimer) this.levelTimer = setInterval(() => this.pollLevels(), LEVEL_POLL_MS);
    if (!on && this.levelTimer) {
      clearInterval(this.levelTimer);
      this.levelTimer = null;
      this.speaking.value = new Set();
      this.loudAt.clear();
      this.energy.clear();
    }
  }

  /**
   * One look at every peer. Two signals, because each misses something: the latest packet's level catches the
   * middle of a word, but it is only the last 20 ms, so a short sound between two polls slips through; the
   * receiver's total audio energy only ever grows, so any sound since the last look shows up as a jump.
   */
  private pollLevels() {
    const t = Date.now();
    // A hidden tab has no rings to draw: look rarely (the music still ducks for whoever talks)
    if (document.hidden && t - this.lastHiddenPoll < 1000) return;
    this.lastHiddenPoll = t;
    // getSynchronizationSources is synchronous and, in Chrome, waits for the WebRTC worker thread: at 10 Hz per link it was
    // the biggest cost on the main thread. The packet level is only needed for the middle of a word, so look at it less often;
    // the energy below (async getStats) still catches every sound between two looks.
    const lookAtPacket = t - this.lastPacketLook >= PACKET_LOOK_MS;
    if (lookAtPacket) this.lastPacketLook = t;
    for (const l of this.links.values()) {
      // someone whose mic is off is looked at rarely (see MUTED_LOOK_MS)
      let rare = false;
      if (this.house.peer?.(l.sid)?.mic === false) {
        l.mutedAt ??= t;
        rare = !l.heardMuted && t - l.mutedAt >= MUTED_GRACE_MS;
        if (rare) {
          if (t - (l.mutedLook ?? 0) < MUTED_LOOK_MS) continue;
          l.mutedLook = t;
        }
      } else if (l.mutedAt !== undefined) {
        // their mic is on again: what arrives from now on is compared with one look ago, as if no look had been left out
        // (silence adds no energy, so the amount kept from the last rare look is still theirs)
        const kept = this.energy.get(l.sid);
        if (kept && !l.heardMuted) kept.at = Math.max(kept.at, t - LEVEL_POLL_MS);
        l.mutedAt = undefined;
        l.mutedLook = undefined;
        l.heardMuted = false;
      }
      const rx = l.pc.getTransceivers()[0]?.receiver;
      if (lookAtPacket && !rare) {
        try {
          // RTP contributing sources carry the latest audio level (0..1) without a stats round trip
          const level = rx?.getSynchronizationSources?.()[0]?.audioLevel ?? 0;
          if (level > LOUD_LEVEL) this.loudAt.set(l.sid, t);
        } catch {
          // not supported: no rings
        }
      }
      if (!l.reading) void this.readEnergy(l, rx, t, rare);
    }
    if (this.forwarded.size && !this.pollingForwarded && t - this.lastForwardedPoll >= 300)
      void this.forwardedLevels(t);
    this.publishSpeaking(t);
  }

  /** One report for the entire receiver, independent of the number of participants. */
  private async forwardedLevels(t: number) {
    const first = this.forwarded.values().next().value;
    if (!first) return;
    this.lastForwardedPoll = t;
    this.pollingForwarded = true;
    try {
      const mids = new Map<string, number>();
      for (const l of this.forwarded.values()) {
        const mid = l.sfu?.mic?.transceiver.mid;
        if (mid) mids.set(mid, l.sid);
      }
      if (!mids.size) return;
      const stats = await first.pc.getStats();
      stats.forEach((r) => {
        if (r.type !== 'inbound-rtp' || r.kind !== 'audio') return;
        const sid = mids.get(r.mid);
        if (sid && this.forwarded.get(sid)?.pc === first.pc && r.audioLevel > LOUD_LEVEL) this.loudAt.set(sid, t);
      });
      this.publishSpeaking(t);
    } catch {
      /* Stats can disappear when the room closes. */
    } finally {
      this.pollingForwarded = false;
    }
  }

  /** Sound that arrived since the last look counts as loud (mean power above a level of {@link LOUD_LEVEL}). */
  private async readEnergy(l: Link, rx: RTCRtpReceiver | undefined, t: number, rare = false) {
    if (!rx?.getStats) return;
    l.reading = true;
    try {
      const report = await rx.getStats();
      if (!this.levelTimer || this.links.get(l.sid) !== l) return;
      let energy: number | undefined;
      // the entry is asked for by the id it had last time: walking the whole report builds an object for every entry in it
      const known =
        l.inboundId === undefined ? undefined : (report as unknown as Map<string, RTCStats>).get(l.inboundId);
      const energyOf = (r: RTCStats | undefined) => {
        const e = r?.type === 'inbound-rtp' ? (r as { totalAudioEnergy?: unknown }).totalAudioEnergy : undefined;
        return typeof e === 'number' ? e : undefined;
      };
      energy = energyOf(known);
      if (energy === undefined)
        report.forEach((r: RTCStats, id: string) => {
          const e = energyOf(r);
          if (e === undefined) return;
          energy = e;
          l.inboundId = id;
        });
      if (energy === undefined) return;
      const before = this.energy.get(l.sid);
      this.energy.set(l.sid, { at: t, value: energy });
      if (before && energy - before.value > LOUD_LEVEL ** 2 * ((t - before.at) / 1000)) {
        this.loudAt.set(l.sid, t);
        // (heard although the house says their mic is off: they are measured like everyone else until it says otherwise)
        if (rare) l.heardMuted = true;
        this.publishSpeaking(Date.now());
      }
    } catch {
      // not supported: the level above still works
    } finally {
      l.reading = false;
    }
  }

  private publishSpeaking(t: number) {
    const now = new Set<number>();
    for (const l of this.allLinks()) if (t - (this.loudAt.get(l.sid) ?? 0) < SPEAK_HOLD_MS) now.add(l.sid);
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

  /** Cut over a single peer with no double playback. A legacy client stays on its own mesh link. */
  private receive(sid: number, media: SfuMedia | null) {
    let l = this.forwarded.get(sid);
    if (!media) {
      if (!l) return;
      this.forwarded.delete(sid);
      l.audio.srcObject = null;
      l.audio.remove();
      this.loudAt.delete(sid);
      this.energy.delete(sid);
      const next = new Map(this.remote.peek());
      next.delete(sid);
      this.remote.value = next;
      return;
    }
    this.allowed.delete(sid);
    this.drop(sid, true);
    if (!l) {
      l = { sid, pc: media.pc, offerer: false, pendingIce: [], audio: this.audioFor(sid) };
      this.forwarded.set(sid, l);
    }
    if (l.sfu?.mic !== media.mic) {
      l.audio.srcObject = media.mic?.stream ?? null;
      if (media.mic) void l.audio.play().catch(() => undefined);
    }
    l.sfu = media;
    const prev = this.remote.peek().get(sid);
    const cam = media.cam?.stream ?? null;
    const screen = media.screen?.stream ?? null;
    if (!prev || prev.cam !== cam || prev.screen !== screen) this.setRemote(sid, { connected: true, cam, screen });
  }

  private audioFor(sid: number) {
    const audio = new Audio();
    audio.autoplay = true;
    // nobody pauses a voice on purpose: a pause is the system taking the speakers (a call, another app), so start again
    audio.addEventListener('pause', () => {
      voiceLog(`audio pause #${sid} hasSrc=${audio.srcObject ? 1 : 0}`);
      if (audio.srcObject && (this.links.get(sid) ?? this.forwarded.get(sid))?.audio === audio)
        void audio.play().catch((err: unknown) => {
          voiceLog(`pause-replay err #${sid} ${err instanceof Error ? err.name : String(err)}`);
        });
    });
    audio.muted = this.muted && !this.talkers.has(sid);
    this.host.append(audio);
    return audio;
  }

  private create(sid: number, offerer: boolean, gen?: number): Link {
    const pc = new RTCPeerConnection({ iceServers: this.iceServers, bundlePolicy: 'max-bundle' });
    const audio = this.audioFor(sid);
    const link: Link = { sid, pc, offerer, pendingIce: [], audio, gen: offerer ? newGen() : gen };
    voiceLog(`create #${sid} ${offerer ? 'offerer' : 'answerer'} gen=${link.gen ?? '-'} mySid=${this.mySid}`);
    this.links.set(sid, link);
    const tries = (this.attempts.get(sid) ?? 0) + 1;
    this.attempts.set(sid, tries);
    this.armConnect(link, CONNECT_MS[Math.min(tries, CONNECT_MS.length) - 1]!);
    this.setRemote(sid, { cam: null, screen: null, connected: false });

    pc.onicecandidate = (e) =>
      this.house.send({
        t: 'rtc',
        to: sid,
        data: { kind: 'ice', candidate: e.candidate ? (e.candidate.toJSON() as never) : null, ...genOf(link) },
      });
    pc.ontrack = (e) => {
      if (this.links.get(sid) !== link) return;
      const i = pc.getTransceivers().indexOf(e.transceiver);
      const stream = new MediaStream([e.track]);
      if (i === 0) {
        voiceLog(`ontrack #${sid} audio ${e.track.readyState}${e.track.muted ? ',MUTED' : ''}`);
        audio.srcObject = stream;
        void audio.play().catch((err: unknown) => {
          voiceLog(`ontrack-play err #${sid} ${err instanceof Error ? err.name : String(err)}`);
        });
      } else if (i === 1) this.setRemote(sid, { cam: stream });
      else if (i === 2) this.setRemote(sid, { screen: stream });
    };
    pc.onconnectionstatechange = () => {
      if (this.links.get(sid) !== link) return;
      const st = pc.connectionState;
      voiceLog(`pc #${sid} state=${st} ice=${pc.iceConnectionState}`);
      this.setRemote(sid, { connected: st === 'connected' });
      if (st === 'connected') {
        if (link.connectTimer) clearTimeout(link.connectTimer);
        link.connectTimer = undefined;
        this.attempts.delete(sid);
      }
      this.watchDown(link);
    };
    if (offerer) {
      for (const kind of KINDS) pc.addTransceiver(kind, { direction: 'sendrecv' });
      pc.onnegotiationneeded = async () => {
        try {
          await pc.setLocalDescription();
          if (this.links.get(sid) !== link) return;
          const d = pc.localDescription;
          if (d)
            this.house.send({ t: 'rtc', to: sid, data: { kind: 'sdp', type: 'offer', sdp: d.sdp, ...genOf(link) } });
        } catch {
          // a newer negotiation will follow
        }
      };
      this.syncLink(link);
    }
    return link;
  }

  /**
   * A dropped link used to wait for the browser to call it "failed" (about 30 s in Chrome) and then only tried an ICE
   * restart on the same connection, so a voice that cut out in the middle of a talk often stayed gone. Now a link
   * that is down for {@link RECOVER_MS} (or failed) is rebuilt from scratch. Only the offerer rebuilds, so the two
   * sides never both start a new connection at once; the answerer asks it to with "hi" and takes the new offer
   * in place of its old link (see the fingerprint check in {@link onSignal}).
   */
  private watchDown(link: Link) {
    const st = link.pc.connectionState;
    const down = st === 'disconnected' || st === 'failed';
    if (!down) {
      if (link.downTimer) clearTimeout(link.downTimer);
      link.downTimer = undefined;
      return;
    }
    if (link.downTimer && st !== 'failed') return;
    if (link.downTimer) clearTimeout(link.downTimer);
    link.downTimer = setTimeout(() => this.recover(link), st === 'failed' ? 0 : RECOVER_MS);
  }

  /** (Re)start the wait for this link to connect; a link that is not connected when it ends goes through {@link recover}. */
  private armConnect(link: Link, ms: number) {
    if (link.connectTimer) clearTimeout(link.connectTimer);
    link.connectTimer = setTimeout(() => this.recover(link), ms);
  }

  /** The link is down for good or never came up: the offerer starts a new connection, the answerer asks it to. */
  private recover(link: Link) {
    link.downTimer = undefined;
    link.connectTimer = undefined;
    const { sid, pc } = link;
    if (this.links.get(sid) !== link) return;
    const st = pc.connectionState;
    if (st === 'connected' || st === 'closed') return;
    const shouldOffer = this.mySid ? this.mySid < sid : link.offerer;
    voiceLog(`recover #${sid} state=${st} offerer=${link.offerer ? 1 : 0} shouldOffer=${shouldOffer ? 1 : 0} mySid=${this.mySid}`);
    if (!shouldOffer) {
      if (link.offerer) this.drop(sid, false);
      this.house.send({ t: 'rtc', to: sid, data: { kind: 'hi' } });
      if (this.links.get(sid) === link) {
        // if the offerer never answers the "hi", ask again later (a rebuild replaces this link and its timer)
        const tries = this.attempts.get(sid) ?? 1;
        this.attempts.set(sid, tries + 1);
        this.armConnect(link, CONNECT_MS[Math.min(tries, CONNECT_MS.length - 1)]!);
      }
      return;
    }
    const wait = (this.rebuiltAt.get(sid) ?? 0) + REBUILD_GAP_MS - Date.now();
    if (wait > 0) {
      this.armConnect(link, wait);
      return;
    }
    this.rebuiltAt.set(sid, Date.now());
    this.drop(sid, false);
    this.create(sid, true);
  }

  private async onSignal(from: number, data: RtcSignal) {
    const ok = this.allowed.has(from);
    let link = this.links.get(from);
    switch (data.kind) {
      case 'hi':
        if (!ok || this.mySid >= from) {
          voiceLog(`IGNORE hi #${from} ok=${ok ? 1 : 0} mySid=${this.mySid}`);
          return;
        }
        // "Please call me" means the peer holds no link to us. If ours never connected, its offer was lost
        // (e.g. it arrived before they let us in, as when two people step into a private room together): start over.
        if (link) {
          if (!link.offerer || link.pc.connectionState === 'connected') {
            voiceLog(`IGNORE hi #${from} offerer=${link.offerer ? 1 : 0} state=${link.pc.connectionState}`);
            return;
          }
          // we just rebuilt this link (our own timer saw it drop too): the new offer is on its way, don't start a third
          if (Date.now() - (this.rebuiltAt.get(from) ?? 0) < REBUILD_GAP_MS) {
            voiceLog(`IGNORE hi #${from} rebuildGap`);
            return;
          }
          voiceLog(`rx hi #${from} -> rebuild`);
          this.drop(from, false);
          this.rebuiltAt.set(from, Date.now());
        } else {
          voiceLog(`rx hi #${from} -> create`);
        }
        this.create(from, true);
        return;
      case 'bye':
        // a "bye" from a connection we no longer hold must not close the new one
        if (link && stale(link, data.gen)) {
          voiceLog(`IGNORE bye #${from} stale gen=${data.gen ?? '-'}`);
          return;
        }
        voiceLog(`rx bye #${from}`);
        this.drop(from, false);
        return;
      case 'sdp':
        if (data.type === 'offer') {
          if (!ok) {
            voiceLog(`IGNORE offer #${from} !allowed`);
            return;
          }
          if (link?.offerer) {
            if (this.mySid && this.mySid < from) {
              voiceLog(`IGNORE offer #${from} (link.offerer=1 mySid=${this.mySid})`);
              return; // the lower id offers; ignore a stray offer
            }
            voiceLog(`replace stale offerer #${from} (mySid=${this.mySid})`);
            this.drop(from, false);
            link = undefined;
          }
          // an offer from a new connection (the offerer rebuilt a dropped link) replaces the one we hold. Only a link
          // that is down: while two people open the mic at once, the offerer starts over before our answer reaches it
          // and would take that answer for its new connection, so a link still coming up renegotiates in place.
          // With a generation on the offer, a new one always replaces the link (and a late answer or candidate of the old
          // one is then ignored by the offerer / by us). Peers from before generations fall back on the fingerprint.
          const held = link?.pc.remoteDescription?.sdp;
          const down = ['disconnected', 'failed', 'closed'].includes(link?.pc.connectionState ?? '');
          const replaced =
            data.gen !== undefined
              ? link?.gen !== data.gen
              : !!held && down && fingerprint(held) !== fingerprint(data.sdp);
          if (link && replaced) {
            this.drop(from, false);
            link = undefined;
          }
          link ??= this.create(from, false, data.gen);
          await link.pc.setRemoteDescription({ type: 'offer', sdp: data.sdp });
          if (this.links.get(from) !== link) return;
          for (const t of link.pc.getTransceivers()) t.direction = 'sendrecv';
          this.syncLink(link);
          await link.pc.setLocalDescription();
          if (this.links.get(from) !== link) return;
          const d = link.pc.localDescription;
          if (d)
            this.house.send({ t: 'rtc', to: from, data: { kind: 'sdp', type: 'answer', sdp: d.sdp, ...genOf(link) } });
        } else if (link?.offerer) {
          // an answer to a connection we already dropped (the offer was restarted meanwhile) is not for this one
          if (stale(link, data.gen)) return;
          // a late or repeated answer (the offer was restarted meanwhile) has nothing to answer: ignore it
          if (link.pc.signalingState !== 'have-local-offer') return;
          await link.pc.setRemoteDescription({ type: 'answer', sdp: data.sdp });
          if (this.links.get(from) !== link) return;
        } else return;
        for (const c of link.pendingIce.splice(0)) await link.pc.addIceCandidate(c).catch(() => undefined);
        return;
      case 'ice':
        if (!link || stale(link, data.gen)) return;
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
    voiceLog(`drop #${sid} notify=${notify ? 1 : 0} state=${l.pc.connectionState} offerer=${l.offerer ? 1 : 0}`);
    this.links.delete(sid);
    this.loudAt.delete(sid);
    this.energy.delete(sid);
    if (l.downTimer) clearTimeout(l.downTimer);
    if (l.connectTimer) clearTimeout(l.connectTimer);
    if (notify) this.house.send({ t: 'rtc', to: sid, data: { kind: 'bye', ...genOf(l) } });
    l.pc.ontrack = null;
    l.pc.onicecandidate = null;
    l.pc.onconnectionstatechange = null;
    l.pc.onnegotiationneeded = null;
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
