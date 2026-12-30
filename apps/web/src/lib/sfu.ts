import { signal } from '@preact/signals';
import {
  type NetKind,
  SFU_CAMERAS,
  SFU_SCREENS,
  type SfuKind,
  type SfuMember,
  type SfuMessage,
  type SfuReply,
  type SfuRequest,
  type SfuRoom,
  type SfuSource,
} from '@tangwong/protocol';
import type { HouseSession } from './house';
import type { LocalMedia } from './media';
import { screenBitrate, tuneScreenSender } from './screen-send';
import type { TrafficPart } from './traffic';

/** Stable camera selection. Never sacrifice a microphone to fit a picture. */
export function subscriptions(room: SfuRoom, self: number, pinned?: number): SfuSource[] {
  let cams = SFU_CAMERAS;
  let screens = SFU_SCREENS;
  const sources: SfuSource[] = [];
  const priority = (sid: number) => (sid === pinned ? -1 : sid);
  const members = [...room.members].sort((a, b) => priority(a.sid) - priority(b.sid));
  for (const { sid, rev, kinds, trackRevs } of members) {
    if (sid === self) continue;
    for (const kind of kinds) {
      if (kind === 'cam' && cams-- <= 0) continue;
      if (kind === 'screen' && screens-- <= 0) continue;
      sources.push({ sid, rev: trackRevs?.[kind] ?? rev, kind });
    }
  }
  return sources;
}
const key = (t: SfuSource) => [t.sid, t.rev, t.kind].join('/');
type Incoming = { source: SfuSource; transceiver: RTCRtpTransceiver; stream: MediaStream };
export type SfuMedia = { pc: RTCPeerConnection; mic?: Incoming; cam?: Incoming; screen?: Incoming };
type Sink = (sid: number, media: SfuMedia | null) => void;
type Action = SfuRequest['action'];
class ReceiverReset extends Error {}

async function localSdp(pc: RTCPeerConnection) {
  await pc.setLocalDescription();
  // The SFU doesn't trickle ICE. Include server-reflexive and relay candidates, but don't stall on an unreachable STUN server.
  if (pc.iceGatheringState !== 'complete')
    await new Promise<void>((resolve) => {
      const done = () => {
        pc.removeEventListener('icegatheringstatechange', changed);
        clearTimeout(timer);
        resolve();
      };
      const changed = () => {
        if (pc.iceGatheringState === 'complete') done();
      };
      const timer = setTimeout(done, 2000);
      pc.addEventListener('icegatheringstatechange', changed);
    });
  if (!pc.localDescription?.sdp || pc.signalingState === 'closed') throw new Error('No local description');
  return pc.localDescription.sdp;
}
async function connected(pc: RTCPeerConnection) {
  if (pc.connectionState === 'connected') return;
  await new Promise<void>((resolve, reject) => {
    function finish(ok: boolean) {
      clearTimeout(timeout);
      pc.removeEventListener('connectionstatechange', onChange);
      if (ok) resolve();
      else reject(new Error('SFU disconnected'));
    }
    function onChange() {
      if (pc.connectionState === 'connected') finish(true);
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') finish(false);
    }
    const timeout = setTimeout(() => finish(false), 10000);
    pc.addEventListener('connectionstatechange', onChange);
    onChange();
  });
}

/**
 * One outgoing copy per local track and a single receiver connection for the whole call.
 * The house assigns a fresh epoch when the audience changes. Only ready peers switch away from P2P.
 */
export class SfuClient {
  readonly status = signal<'off' | 'joining' | 'active' | 'fallback'>('off');
  private room: SfuRoom | null = null;
  // Index only the latest accepted room. A room announcement can arrive during any SDP exchange.
  private readonly members = new Map<number, SfuMember>();
  private offered: SfuRoom | null = null;
  private tx?: RTCPeerConnection;
  private rx?: RTCPeerConnection;
  private senders = new Map<SfuKind, RTCRtpSender>();
  private incoming = new Map<string, Incoming>();
  private waitingForMic = new Map<number, { track: MediaStreamTrack; cancel: () => void }>();
  private routed = new Set<number>();
  private run = 0;
  private req = 0;
  private waiting?: { req: number; finish: (r?: SfuReply) => void };
  private ready = false;
  private working = false;
  private dirty = false;
  private timer?: ReturnType<typeof setTimeout>;
  private failures = 0;
  private recoveringReceiver = false;
  private pinned?: number;
  private scope = '';
  private deferMesh = new Map<number, number>();
  private nextPublish = 0;

  /** The SFU connections and the media kind behind each transceiver (by mid), for traffic reports. */
  trafficParts(): TrafficPart[] {
    const kind = (k: SfuKind): NetKind => (k === 'mic' ? 'audio' : k === 'cam' ? 'video' : 'screen');
    const parts: TrafficPart[] = [];
    if (this.tx) {
      const kinds = new Map<string, NetKind>();
      for (const t of this.tx.getTransceivers())
        for (const [k, sender] of this.senders) if (t.sender === sender && t.mid) kinds.set(t.mid, kind(k));
      parts.push({ pc: this.tx, sfu: true, kinds });
    }
    if (this.rx) {
      const kinds = new Map<string, NetKind>();
      for (const i of this.incoming.values()) if (i.transceiver.mid) kinds.set(i.transceiver.mid, kind(i.source.kind));
      parts.push({ pc: this.rx, sfu: true, kinds });
    }
    return parts;
  }

  constructor(
    private house: HouseSession,
    private media: LocalMedia,
    private ice: () => RTCIceServer[],
    private sink: Sink,
    private directAudio: (sid: number) => boolean = () => true,
  ) {
    house.onSfu = (m) => this.message(m);
  }

  route(wanted: Set<number>, allowed: Set<number>) {
    // Keep existing direct links until media arrives. Avoid starting up to eight new peer calls
    // per person during the same short burst of negotiations. Legacy peers can still call us.
    if (this.deferMesh.size && this.status.peek() !== 'fallback') {
      const now = Date.now();
      for (const [sid, until] of this.deferMesh) if (now < until) wanted.delete(sid);
    }
    for (const sid of this.routed) {
      wanted.delete(sid);
      allowed.delete(sid);
    }
  }

  pin(sid: number | null) {
    this.pinned = sid ?? undefined;
    this.refresh();
  }

  /** Stop publishing locally before signalling that I have left a call or joined a private conversation. */
  audience(scope: string) {
    if (this.scope === scope) return;
    this.scope = scope;
    if (this.room && this.room.scope !== scope) this.stop();
    if (this.offered?.scope === scope) this.message({ v: 1, t: 'sfu.room', room: this.offered });
  }

  private message(m: SfuMessage) {
    if (m.t === 'sfu.result') {
      if (this.waiting?.req === m.req) this.waiting.finish(m);
      return;
    }
    const room = m.room;
    if (room?.epoch !== this.room?.epoch) this.stop();
    this.offered = room;
    if (!room || room.scope !== this.scope) return;
    this.room = room;
    this.members.clear();
    for (const member of room.members) this.members.set(member.sid, member);
    for (const sid of this.waitingForMic.keys()) {
      const member = this.members.get(sid);
      if (!member?.kinds.includes('mic')) this.cancelMicWait(sid);
    }
    if (room.joining) {
      const joining = new Set(room.joining);
      for (const sid of this.deferMesh.keys())
        if (!joining.has(sid) && !this.members.has(sid)) this.deferMesh.delete(sid);
      for (const sid of joining) {
        if (!this.deferMesh.has(sid)) this.deferMesh.set(sid, Date.now() + 3000);
      }
    }
    if (this.status.peek() === 'off') this.status.value = 'joining';
    // Remove departed publishers immediately, even if another SDP exchange is in progress.
    for (const sid of this.routed) if (!this.members.has(sid)) this.remove(sid);
    this.refresh();
  }

  private cancelMicWait(sid: number) {
    this.waitingForMic.get(sid)?.cancel();
    this.waitingForMic.delete(sid);
  }

  /** ICE can connect before a remote microphone delivers its first packet. Leave the direct link alone until then. */
  private micReady(sid: number, mic: Incoming | undefined) {
    const track = mic?.transceiver.receiver.track;
    if (track?.readyState === 'ended') throw new Error('SFU microphone ended');
    // With no working direct audio to protect, attach the stream immediately. Chrome can wait
    // for a player before it starts consuming an incoming track.
    if (!track?.muted || !this.directAudio(sid)) {
      this.cancelMicWait(sid);
      return true;
    }
    if (this.waitingForMic.get(sid)?.track !== track) {
      this.cancelMicWait(sid);
      const retry = () => {
        this.cancelMicWait(sid);
        this.refresh();
      };
      track.addEventListener('unmute', retry);
      track.addEventListener('ended', retry);
      this.waitingForMic.set(sid, {
        track,
        cancel: () => {
          track.removeEventListener('unmute', retry);
          track.removeEventListener('ended', retry);
        },
      });
    }
    return false;
  }

  private remove(sid: number) {
    this.routed.delete(sid);
    this.sink(sid, null);
  }

  private clear() {
    this.run++;
    clearTimeout(this.timer);
    this.timer = undefined;
    this.waiting?.finish();
    this.tx?.close();
    this.rx?.close();
    this.tx = this.rx = undefined;
    this.senders.clear();
    this.incoming.clear();
    for (const sid of this.waitingForMic.keys()) this.cancelMicWait(sid);
    this.deferMesh.clear();
    this.nextPublish = 0;
    for (const sid of this.routed) this.remove(sid);
    this.recoveringReceiver = false;
    this.ready = this.working = this.dirty = false;
  }

  stop() {
    this.offered = null;
    this.room = null;
    this.members.clear();
    this.clear();
    this.failures = 0;
    this.status.value = 'off';
  }

  private failed(run: number, error?: unknown) {
    if (run !== this.run || !this.room) return;
    if (error instanceof ReceiverReset && !this.recoveringReceiver) {
      this.recoveringReceiver = true;
      this.rx?.close();
      this.rx = undefined;
      this.incoming.clear();
      for (const sid of this.waitingForMic.keys()) this.cancelMicWait(sid);
      for (const sid of this.routed) this.remove(sid);
      this.working = false;
      this.refresh();
      return;
    }
    this.clear();
    this.status.value = 'fallback';
    // Withdraw our publication, so every working peer can use mesh with us while we retry.
    this.house.send({ t: 'sfu', epoch: this.room.epoch, req: ++this.req, action: { op: 'reset' } });
    this.timer = setTimeout(
      () => {
        this.timer = undefined;
        this.status.value = 'joining';
        this.refresh();
      },
      Math.min(60000, 3000 * 2 ** Math.min(this.failures++, 5)) + Math.random() * 1000,
    );
  }

  /** Coalesce membership bursts. There can never be two outstanding mutations or offers. */
  refresh() {
    if (!this.room) return;
    this.dirty = true;
    if (this.working || this.timer) return;
    const run = this.run;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.working = true;
      this.dirty = false;
      void this.sync(run)
        .then(() => {
          if (run !== this.run) return;
          this.working = false;
          if (this.dirty) this.refresh();
        })
        .catch((err) => this.failed(run, err));
    }, 120);
  }

  private request(run: number, action: Action): Promise<SfuReply> {
    if (run !== this.run || !this.room || !this.house.open) throw new Error('Call ended');
    const req = ++this.req;
    const epoch = this.room.epoch;
    return new Promise((resolve, reject) => {
      const finish = (r?: SfuReply) => {
        clearTimeout(timer);
        this.waiting = undefined;
        if (r?.ok || r?.stale) resolve(r);
        else if (r?.retryReceiver) reject(new ReceiverReset());
        else reject(new Error('SFU unavailable'));
      };
      const timer = setTimeout(finish, 18000);
      this.waiting = { req, finish };
      this.house.send({ t: 'sfu', epoch, req, action });
    });
  }

  private connection(run: number) {
    const pc = new RTCPeerConnection({ iceServers: this.ice(), bundlePolicy: 'max-bundle' });
    let down: ReturnType<typeof setTimeout> | undefined;
    pc.onconnectionstatechange = () => {
      clearTimeout(down);
      if (pc !== this.tx && pc !== this.rx) return;
      if (pc.connectionState === 'failed') this.failed(run);
      if (pc.connectionState === 'disconnected')
        down = setTimeout(() => {
          if ((pc === this.tx || pc === this.rx) && pc.connectionState === 'disconnected') this.failed(run);
        }, 4000);
    };
    return pc;
  }

  private async publish(run: number): Promise<void> {
    const media = this.media;
    const tracks = new Map<SfuKind, MediaStreamTrack>();
    // A muted microphone continues to send silence and can resume without negotiation.
    if (media.micTrack && (media.mic.value || this.senders.has('mic'))) tracks.set('mic', media.micTrack);
    if (media.camTrack) tracks.set('cam', media.camTrack);
    if (media.screenTrack) tracks.set('screen', media.screenTrack);
    const changed = tracks.size !== this.senders.size || [...tracks.keys()].some((k) => !this.senders.has(k));
    const retained = [...tracks.keys()].filter((kind) => this.senders.has(kind));
    const incremental = this.room?.incremental && this.ready && this.tx && retained.length > 0;
    if (!changed || incremental) {
      for (const kind of retained) {
        const sender = this.senders.get(kind)!;
        const track = tracks.get(kind)!;
        if (sender.track !== track) await sender.replaceTrack(track);
        if (kind === 'screen') await tuneScreenSender(sender, screenBitrate(media.reducedVideo));
        if (run !== this.run) return;
      }
    }
    if (changed) {
      // Camera and screen controls can change faster than the provider's publish window. Re-read
      // the current tracks after the wait, so rapidly cancelled captures are never advertised.
      const wait = this.nextPublish - Date.now();
      if (wait > 0) {
        await new Promise<void>((resolve) => setTimeout(resolve, wait));
        if (run === this.run) await this.publish(run);
        return;
      }
      const removed = [...this.senders.keys()].filter((kind) => !tracks.has(kind));
      if (incremental && this.tx && removed.length) {
        // Stop only the removed transceivers. Renegotiate additions separately after the publish cooldown.
        const pc = this.tx;
        const txs = pc.getTransceivers();
        for (const kind of removed) {
          const tr = txs.find((t) => t.sender === this.senders.get(kind));
          if (!tr) throw new Error('Unknown publisher track');
          tr.stop();
          this.senders.delete(kind);
        }
        const sdp = await localSdp(pc);
        const r = await this.request(run, { op: 'withdraw', kinds: removed, sdp });
        await pc.setRemoteDescription({ type: 'answer', sdp: r.sdp });
        if (run === this.run && tracks.size > this.senders.size) this.dirty = true;
      } else {
        if (!incremental) {
          this.ready = false;
          this.tx?.close();
          this.tx = undefined;
          this.senders.clear();
        }
        if (!tracks.size) {
          await this.request(run, { op: 'publish', tracks: [], sdp: 'off' });
        } else {
          this.tx ??= this.connection(run);
          const pc = this.tx;
          const added = [...tracks].filter(([kind]) => !this.senders.has(kind));
          const outgoing = added.map(([kind, track]) => {
            const maxBitrate = kind === 'mic' ? 64000 : kind === 'cam' ? 500000 : screenBitrate(media.reducedVideo);
            const tr = pc.addTransceiver(track, { direction: 'sendonly', sendEncodings: [{ maxBitrate }] });
            this.senders.set(kind, tr.sender);
            if (kind === 'screen') void tuneScreenSender(tr.sender, maxBitrate);
            return { kind, tr };
          });
          const sdp = await localSdp(pc);
          const r = await this.request(run, {
            op: incremental ? 'extend' : 'publish',
            sdp,
            tracks: outgoing.map(({ kind, tr }) => ({ kind, mid: tr.mid! })),
          });
          await pc.setRemoteDescription({ type: 'answer', sdp: r.sdp });
          await connected(pc);
        }
      }
      if (run !== this.run) return;
      this.nextPublish = Date.now() + 550;
    }
    if (!this.ready) {
      await this.request(run, { op: 'ready' });
      if (run === this.run) this.ready = true;
    }
  }

  private async sync(run: number) {
    await this.publish(run);
    if (run !== this.run || !this.room) return;
    const snapshot = this.room;
    const wanted = subscriptions(snapshot, this.house.sid.peek(), this.pinned);
    const keep = new Set(wanted.map(key));
    const mids: string[] = [];
    for (const [id, t] of this.incoming) {
      if (keep.has(id)) continue;
      this.incoming.delete(id);
      mids.push(t.transceiver.mid!);
      t.transceiver.stop();
    }
    if (mids.length && this.rx) {
      const pc = this.rx;
      const sdp = await localSdp(pc);
      const r = await this.request(run, { op: 'trim', mids, sdp });
      await pc.setRemoteDescription({ type: 'answer', sdp: r.sdp });
    }
    if (run !== this.run) return;
    const tracks = wanted.filter((t) => !this.incoming.has(key(t)));
    if (tracks.length) {
      this.rx ??= this.connection(run);
      const pc = this.rx;
      const r = await this.request(run, { op: 'pull', tracks });
      if (r.stale) {
        this.dirty = true;
        return;
      }
      await pc.setRemoteDescription({ type: 'offer', sdp: r.sdp });
      const txs = new Map(pc.getTransceivers().map((t) => [t.mid, t]));
      if (run !== this.run) return;
      for (const [i, source] of tracks.entries()) {
        const tr = txs.get(r.mids![i]!);
        if (!tr || tr.receiver.track.kind !== (source.kind === 'mic' ? 'audio' : 'video'))
          throw new Error('Unknown track');
        this.incoming.set(key(source), { source, transceiver: tr, stream: new MediaStream([tr.receiver.track]) });
      }
      const sdp = await localSdp(pc);
      await this.request(run, { op: 'answer', sdp });
      await connected(pc);
    }
    if (run !== this.run) return;
    const peers = new Map<number, SfuMedia>();
    for (const t of this.incoming.values()) {
      const { sid, kind, rev } = t.source;
      const member = this.members.get(sid);
      if (!member?.kinds.includes(kind) || (member.trackRevs?.[kind] ?? member.rev) !== rev) continue;
      const remote = peers.get(sid) ?? { pc: this.rx! };
      remote[kind] = t;
      peers.set(sid, remote);
    }
    for (const p of snapshot.members) {
      if (p.sid === this.house.sid.peek()) continue;
      if (this.members.get(p.sid)?.rev !== p.rev) continue;
      const remote = peers.get(p.sid);
      if (p.kinds.includes('mic') && (!remote?.mic || !this.micReady(p.sid, remote.mic))) continue;
      this.deferMesh.delete(p.sid);
      this.routed.add(p.sid);
      this.sink(p.sid, remote ?? null);
    }
    this.recoveringReceiver = false;
    this.failures = 0;
    this.status.value = 'active';
  }
}
