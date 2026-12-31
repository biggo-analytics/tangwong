import { effect, signal } from '@preact/signals';
import type { RtcSignal } from '@tangwong/protocol';
import type { HouseSession } from './house';
import type { LocalMedia } from './media';
import { friendsVolume } from './mixer';
import { personGain, personRev } from './person-volume';
import { sampleVoice, sendVoiceCoverage } from './quality';
import { screenBitrate, tuneScreenSender } from './screen-send';
import { SfuClient, type SfuMedia } from './sfu';
import { meshKinds, trafficSince } from './traffic';
import { voiceStats } from './voice-stats';
import { voiceCheckOn, voiceLog } from './voicecheck';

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
const VOICE_GRACE_MS = 5000;
const STALL_MS = 10000;

interface ExpectedVoice {
  since: number;
  playbackLogged?: boolean;
  lastHealthy?: number;
  missingSince?: number;
  progress?: { track: MediaStreamTrack; bytes: number; at: number };
}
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
  /** How loud they should be before the friends' master volume (0 to 1: nearness, a call, a talk). Missing: 1. */
  gain?: number;
  /** Set once a voice is louder than an audio element can go (volume tops out at 1): the Web Audio gain that carries it. */
  boost?: GainNode;
  boostSrc?: MediaStreamAudioSourceNode;
  /** The stream `boostSrc` was made from. */
  boostFor?: MediaStream | null;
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
  private expected = new Map<number, ExpectedVoice>();
  private readonly diagnostics = voiceCheckOn();
  private coverageAt = 0;
  private checkingCoverage = false;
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
  /** Follows the friends' master volume: every voice is moved when the person drags the slider. */
  private stopMaster: (() => void) | null = null;
  private muted = false;
  private muteTalkers = false;
  private silent(sid: number) {
    return this.muted && (this.muteTalkers || !this.talkers.has(sid));
  }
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
      (sid) => {
        const l = this.links.get(sid);
        return l?.pc.connectionState === 'connected' && !!l.audio.srcObject && !l.audio.paused;
      },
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
      this.expected.delete(sid);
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
    this.stopMaster = effect(() => {
      const master = friendsVolume.value;
      personRev.value;
      for (const l of this.allLinks()) this.applyVolume(l, master);
    });
  }

  /** The people I hold a link to (wanted or not), so the cap can keep the links that already work. */
  linked(): ReadonlySet<number> {
    return new Set(this.links.keys());
  }

  /** Track the audience independently of open links, including peers never reached by either transport. */
  expectVoices(voices: ReadonlySet<number>): number {
    // A hidden or frozen page cannot verify how long an interruption lasted.
    if (document.hidden) {
      this.expected.clear();
      return 0;
    }
    const now = Date.now();
    for (const sid of this.expected.keys()) {
      if (!voices.has(sid) || this.silent(sid)) this.expected.delete(sid);
    }
    let missing = 0;
    for (const sid of voices) {
      if (this.silent(sid)) continue;
      const entry = this.expected.get(sid);
      if (!entry) this.expected.set(sid, { since: now });
      else if (entry.missingSince !== undefined) missing++;
    }
    return missing;
  }

  /** Silence is legitimate. Only flag unavailable playback or a sustained stop in known RTP byte counters. */
  private async checkCoverage() {
    if (this.checkingCoverage || !this.expected.size || document.hidden) return;
    this.checkingCoverage = true;
    try {
      const now = Date.now();
      const stats = new Map<RTCPeerConnection, ReturnType<typeof voiceStats>>();
      let expected = 0,
        missing = 0,
        missingMs = 0;
      await Promise.all(
        [...this.expected].map(async ([sid, entry]) => {
          const link = this.forwarded.get(sid) ?? this.links.get(sid);
          const mic = link?.sfu ? link.sfu.mic?.transceiver : link?.pc.getTransceivers()[0];
          const track = mic?.receiver.track;
          let gap: number | undefined;
          if (
            link?.pc.connectionState !== 'connected' ||
            !track ||
            track.readyState !== 'live' ||
            !track.enabled ||
            track.muted ||
            !link.audio.srcObject ||
            link.audio.paused ||
            link.audio.muted ||
            (!link.audio.volume && !link.boost)
          ) {
            gap = entry.missingSince ?? (entry.lastHealthy === undefined ? entry.since : now);
            entry.progress = undefined;
          } else {
            const snapshot = stats.get(link.pc) ?? voiceStats(link.pc);
            stats.set(link.pc, snapshot);
            const bytes = (await snapshot).audio(mic)?.bytes;
            if (link !== (this.forwarded.get(sid) ?? this.links.get(sid))) return;
            const last = entry.progress;
            if (bytes === undefined) entry.progress = undefined;
            else if (!last || last.track !== track || last.bytes !== bytes) entry.progress = { track, bytes, at: now };
            else if (now - last.at >= STALL_MS) gap = last.at;
          }
          if (this.expected.get(sid) !== entry || now - entry.since < VOICE_GRACE_MS) return;
          if (gap === undefined) entry.lastHealthy = now;
          entry.missingSince = gap;
          expected++;
          if (gap !== undefined) {
            missing++;
            missingMs += Math.min(86_400_000, Math.max(0, now - gap));
          }
        }),
      );
      if (this.diagnostics && !document.hidden && expected)
        voiceLog('voice-coverage', 'expected', expected, 'missing', missing, 'missingMs', missingMs);
      if (this.house.quality && !document.hidden && expected && now >= this.coverageAt) {
        this.coverageAt = now + 60000;
        sendVoiceCoverage(expected, missing, missingMs);
      }
    } finally {
      this.checkingCoverage = false;
    }
  }

  /**
   * Things that go wrong without any event telling us: the system paused an <audio> (a call, another app took the
   * speakers, a phone locked), or a replaceTrack failed once and the sender still holds an old track.
   * Both are put right here, quietly.
   */
  heal() {
    void this.checkCoverage();
    if (this.house.quality && !document.hidden && Date.now() >= this.sampleAt) {
      this.sampleAt = Date.now() + 60000;
      const links = [...this.allLinks()].filter(
        (l) => l.pc.connectionState === 'connected' && !l.audio.muted && (l.audio.volume > 0 || !!l.boost),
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
      const trackState = (t?: MediaStreamTrack | null) =>
        t ? `${t.readyState}${t.enabled ? '' : ',off'}${t.muted ? ',muted' : ''}` : 'none';
      out.push({
        sid: l.sid,
        offerer: l.sfu ? undefined : l.offerer,
        state: (l.sfu ? 'SFU ' : '') + l.pc.connectionState,
        ice: l.pc.iceConnectionState ?? '',
        path: snapshot.path,
        bytes: bytes ?? 0,
        energy: Math.round(energy * 1000) / 1000,
        paused: l.audio.paused,
        muted: l.audio.muted,
        volume: l.audio.volume,
        sending: trackState(tr),
        rxTrack: trackState(mic?.receiver.track),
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
    for (const sid of [...this.links.keys()])
      if (!allowed.has(sid)) {
        this.drop(sid, true);
        this.attempts.delete(sid);
        this.hiSent.delete(sid);
      }
    for (const sid of wanted) if (allowed.has(sid) && !this.links.has(sid)) this.open(sid);
  }

  setVolume(sid: number, v: number) {
    const l = this.links.get(sid) ?? this.forwarded.get(sid);
    if (!l) return;
    l.gain = Math.max(0, Math.min(1, v));
    this.applyVolume(l, friendsVolume.peek());
  }

  /** The level I chose for this person (see person-volume.ts): 1 when none, or when they are not in the roster. */
  private personal(sid: number) {
    const uid = this.house.peer?.(sid)?.uid;
    return uid ? personGain(uid) : 1;
  }

  private boostCtx: AudioContext | null = null;

  /**
   * One friend's loudness: how near they are (0 to 1) times the master and personal gains (0 to 2 each).
   * An audio element stops at 1, so beyond that the voice goes through a Web Audio gain (created on demand for the
   * whole level). The remote stream is tapped with createMediaStreamSource, not createMediaElementSource (which gives
   * silence for a WebRTC stream in Chrome). The element keeps playing the stream at volume 0, because Chrome only lets
   * a remote stream flow while it is attached to a playing element. Deafen (`audio.muted`) silences the gain too.
   */
  private applyVolume(l: Link, master: number) {
    const total = (l.gain ?? 1) * master * this.personal(l.sid);
    if (!l.boost && total <= 1) {
      l.audio.volume = total;
      return;
    }
    if (!l.boost) {
      const AC = globalThis.AudioContext;
      if (!AC) {
        l.audio.volume = Math.min(1, total);
        return;
      }
      try {
        this.boostCtx ??= new AC();
        l.boost = this.boostCtx.createGain();
        l.boost.connect(this.boostCtx.destination);
        void this.boostCtx.resume?.();
      } catch {
        l.boost = undefined;
        l.audio.volume = Math.min(1, total);
        return;
      }
    }
    // the stream may have been replaced (a rebuilt link, a new SFU track) since the last look
    const stream = (l.audio.srcObject as MediaStream | null) ?? null;
    if (l.boostFor !== stream && this.boostCtx) {
      l.boostSrc?.disconnect();
      l.boostSrc = undefined;
      l.boostFor = stream;
      if (stream?.getAudioTracks().length) {
        try {
          l.boostSrc = this.boostCtx.createMediaStreamSource(stream);
          l.boostSrc.connect(l.boost);
        } catch {
          l.boostSrc = undefined;
        }
      }
    }
    l.boost.gain.value = l.audio.muted ? 0 : total;
    l.audio.volume = 0;
  }

  private unboost(l: Link) {
    l.boostSrc?.disconnect();
    l.boost?.disconnect();
    l.boostSrc = undefined;
    l.boost = undefined;
    l.boostFor = undefined;
  }

  /** Deafen: mute every incoming voice, except the people I am in a talk with (see {@link setTalkers}). */
  setDeafened(on: boolean, includeTalkers = false) {
    this.muteTalkers = includeTalkers;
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
    if (this.muted) for (const sid of this.expected.keys()) if (this.silent(sid)) this.expected.delete(sid);
    for (const l of this.allLinks()) {
      l.audio.muted = this.silent(l.sid);
      if (l.boost) this.applyVolume(l, friendsVolume.peek());
    }
  }

  private playAudio(audio: HTMLAudioElement, sid: number, tag: string) {
    void audio.play().catch((err: unknown) => voiceLog(tag, sid, err));
  }

  /**
   * Autoplay may be blocked until the user interacts; call this from a click.
   * Pass `rebind = true` after returning from a frozen mobile/tablet background so iOS WebKit re-attaches
   * existing MediaStream `<audio>` elements to the active audio session.
   */
  resumeAudio(rebind = false) {
    voiceLog('resume', rebind, this.links.size, this.forwarded.size);
    for (const l of this.allLinks()) {
      if (rebind && l.audio.srcObject) {
        const src = l.audio.srcObject;
        l.audio.srcObject = null;
        l.audio.srcObject = src;
      }
      this.playAudio(l.audio, l.sid, 'play-err');
    }
  }

  /** Drop stale P2P links after our WebSocket reconnected with a new sid (peers already dropped our old sid on leave). */
  reset() {
    voiceLog('reset', this.links.size, this.mySid);
    this.allowed = new Set();
    this.expected.clear();
    this.sfu.stop();
    for (const sid of [...this.links.keys()]) this.drop(sid, false);
    this.attempts.clear();
    this.hiSent.clear();
    this.rebuiltAt.clear();
  }

  closeAll() {
    this.expected.clear();
    this.allowed = new Set();
    this.house.onRtc = undefined;
    this.house.onLeave = undefined;
    this.house.onReset = undefined;
    this.media.onTracks = undefined;
    this.house.onSfu = undefined;
    this.sfu.stop();
    this.stopMaster?.();
    this.stopMaster = null;
    void this.boostCtx?.close?.().catch(() => {});
    this.boostCtx = null;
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
      this.unboost(l);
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
      // Respect a saved mute from the first forwarded frame, including mesh handoff.
      this.applyVolume(l, friendsVolume.peek());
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
    // Browser playback is observable. Physical audibility and speech onset are not.
    if (this.diagnostics) {
      audio.addEventListener('playing', () => {
        const entry = this.expected.get(sid);
        const link = this.forwarded.get(sid) ?? this.links.get(sid);
        if (!entry || entry.playbackLogged || link?.audio !== audio || document.hidden) return;
        if (!audio.srcObject || audio.muted || (!audio.volume && !link.boost)) return;
        entry.playbackLogged = true;
        voiceLog('first-playback-ms', link.sfu ? 'sfu' : 'mesh', Math.max(0, Date.now() - entry.since));
      });
    }
    // nobody pauses a voice on purpose: a pause is the system taking the speakers (a call, another app), so start again
    audio.addEventListener('pause', () => {
      voiceLog('pause', sid, !!audio.srcObject);
      if (audio.srcObject && (this.links.get(sid) ?? this.forwarded.get(sid))?.audio === audio)
        this.playAudio(audio, sid, 'pause-err');
    });
    audio.muted = this.silent(sid);
    audio.volume = Math.min(1, friendsVolume.peek() * this.personal(sid));
    this.host.append(audio);
    return audio;
  }

  private create(sid: number, offerer: boolean, gen?: number): Link {
    const pc = new RTCPeerConnection({ iceServers: this.iceServers, bundlePolicy: 'max-bundle' });
    const audio = this.audioFor(sid);
    const link: Link = { sid, pc, offerer, pendingIce: [], audio, gen: offerer ? newGen() : gen };
    voiceLog('create', sid, offerer, link.gen, this.mySid);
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
        voiceLog('track', sid, e.track.readyState, e.track.muted);
        audio.srcObject = stream;
        this.applyVolume(link, friendsVolume.peek());
        this.playAudio(audio, sid, 'track-err');
      } else if (i === 1) this.setRemote(sid, { cam: stream });
      else if (i === 2) this.setRemote(sid, { screen: stream });
    };
    pc.onconnectionstatechange = () => {
      if (this.links.get(sid) !== link) return;
      const st = pc.connectionState;
      voiceLog('pc', sid, st, pc.iceConnectionState);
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
    voiceLog('recover', sid, st, link.offerer, shouldOffer, this.mySid);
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
          voiceLog('ign-hi', from, ok, this.mySid);
          return;
        }
        // "Please call me" means the peer holds no link to us. If ours never connected, its offer was lost
        // (e.g. it arrived before they let us in, as when two people step into a private room together): start over.
        if (link) {
          if (!link.offerer || link.pc.connectionState === 'connected') {
            voiceLog('ign-hi', from, link.offerer, link.pc.connectionState);
            return;
          }
          // we just rebuilt this link (our own timer saw it drop too): the new offer is on its way, don't start a third
          if (Date.now() - (this.rebuiltAt.get(from) ?? 0) < REBUILD_GAP_MS) {
            voiceLog('ign-hi', from, 'gap');
            return;
          }
          voiceLog('hi', from, 'rebuild');
          this.drop(from, false);
          this.rebuiltAt.set(from, Date.now());
        } else {
          voiceLog('hi', from, 'new');
        }
        this.create(from, true);
        return;
      case 'bye':
        // a "bye" from a connection we no longer hold must not close the new one
        if (link && stale(link, data.gen)) {
          voiceLog('ign-bye', from, data.gen);
          return;
        }
        voiceLog('bye', from);
        this.drop(from, false);
        return;
      case 'sdp':
        if (data.type === 'offer') {
          if (!ok) {
            voiceLog('ign-off', from, 'denied');
            return;
          }
          if (link?.offerer) {
            if (this.mySid && this.mySid < from) {
              voiceLog('ign-off', from, this.mySid);
              return; // the lower id offers; ignore a stray offer
            }
            voiceLog('re-off', from, this.mySid);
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
      // Also run by the regular look-over, so it lands once the answering side's sender can take it.
      if (i === 2 && tracks[i]) void tuneScreenSender(t.sender, screenBitrate(this.media.reducedVideo));
    });
  }

  private drop(sid: number, notify: boolean) {
    const l = this.links.get(sid);
    if (!l) return;
    voiceLog('drop', sid, notify, l.pc.connectionState, l.offerer);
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
    this.unboost(l);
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
