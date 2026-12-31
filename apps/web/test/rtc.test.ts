import { signal } from '@preact/signals';
import type { RtcSignal } from '@tangwong/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HouseSession, OutMsg } from '../src/lib/house';
import type { LocalMedia } from '../src/lib/media';
import { CONNECT_MS, Mesh, NET_MS, RECOVER_MS } from '../src/lib/rtc';

/** Just enough of RTCPeerConnection to watch which links the mesh opens, keeps and closes. */
class FakePC {
  static all: FakePC[] = [];
  connectionState: RTCPeerConnectionState = 'new';
  signalingState: RTCSignalingState = 'stable';
  localDescription: { type: string; sdp: string } | null = null;
  remoteDescription: unknown = null;
  /** How many answers were handed to setRemoteDescription, and how many it took. */
  answerTries = 0;
  answers = 0;
  onicecandidate: unknown = null;
  ontrack: unknown = null;
  onconnectionstatechange: unknown = null;
  onnegotiationneeded: (() => void) | null = null;
  closed = false;
  /** The receiver's total audio energy: a sound too short for the level to be caught still raises it. */
  energy = 0;
  /** How often the (synchronous, costly) packet level was read. */
  syncCalls = 0;
  /** How often the receiver's stats were read, how often the whole report was walked, and a wait before a read answers. */
  statsCalls = 0;
  walks = 0;
  statsDelay = 0;
  private tx: unknown[] = [];
  /** What the connection's own stats report holds (the traffic report reads it). */
  stats = new Map<string, unknown>();
  constructor() {
    FakePC.all.push(this);
  }
  async getStats() {
    return this.stats;
  }
  addTransceiver() {
    this.tx.push({
      direction: 'sendrecv',
      sender: { track: null, replaceTrack: async () => undefined },
      receiver: {
        getSynchronizationSources: () => {
          this.syncCalls++;
          return [];
        },
        getStats: async () => {
          this.statsCalls++;
          if (this.statsDelay) await new Promise((r) => setTimeout(r, this.statsDelay));
          const report = new Map<string, unknown>([
            ['codec', { type: 'codec' }],
            ['in', { type: 'inbound-rtp', totalAudioEnergy: this.energy }],
          ]);
          const walk = report.forEach.bind(report);
          report.forEach = (f) => {
            this.walks++;
            walk(f);
          };
          return report;
        },
      },
    });
  }
  getTransceivers() {
    return this.tx;
  }
  async setLocalDescription() {
    const answering = this.signalingState === 'have-remote-offer';
    this.localDescription = { type: answering ? 'answer' : 'offer', sdp: 'v=0' };
    this.signalingState = answering ? 'stable' : 'have-local-offer';
  }
  /** Like the browser: it takes a moment, and an answer is only taken while our offer is out. */
  async setRemoteDescription(d: { type: string }) {
    if (d.type === 'answer') this.answerTries++;
    await new Promise((r) => setTimeout(r, 1));
    if (d.type === 'answer') {
      if (this.signalingState !== 'have-local-offer')
        throw new DOMException(`Called in wrong state: ${this.signalingState}`, 'InvalidStateError');
      this.answers++;
    }
    this.remoteDescription = d;
    this.signalingState = d.type === 'offer' ? 'have-remote-offer' : 'stable';
  }
  async addIceCandidate() {}
  restartIce() {}
  close() {
    this.closed = true;
    this.connectionState = 'closed';
  }
}

function setup(mySid: number) {
  const sent: OutMsg[] = [];
  /** What the house knows of each peer (the mesh asks whether their mic is on); nobody listed by default. */
  const peers = new Map<number, { mic: boolean }>();
  const house = {
    net: false,
    quality: false,
    sid: signal(mySid),
    peer: (sid: number) => peers.get(sid),
    send: (m: OutMsg) => sent.push(m),
    onRtc: undefined as ((from: number, data: RtcSignal) => void) | undefined,
    onLeave: undefined as ((sid: number) => void) | undefined,
    onReset: undefined as (() => void) | undefined,
  };
  const media = {
    micTrack: null as MediaStreamTrack | null,
    camTrack: null,
    screenTrack: null,
    onTracks: undefined as (() => void) | undefined,
  };
  const mesh = new Mesh(house as unknown as HouseSession, media as unknown as LocalMedia);
  const signalFrom = async (from: number, data: RtcSignal) => {
    house.onRtc!(from, data);
    await new Promise((r) => setTimeout(r, 0));
  };
  return { mesh, sent, signalFrom, house, media, peers };
}

beforeEach(() => {
  FakePC.all = [];
  vi.stubGlobal('RTCPeerConnection', FakePC);
});
afterEach(() => vi.unstubAllGlobals());

describe('Mesh', () => {
  it('starts over when a peer asks to be called while our offer never connected', async () => {
    // we (sid 1) offer to sid 2 as soon as we may; sid 2 had not let us in yet and dropped the offer
    const { mesh, signalFrom } = setup(1);
    mesh.update(new Set([2]), new Set([2]));
    expect(FakePC.all).toHaveLength(1);
    mesh.update(new Set([2]), new Set([2]));
    expect(FakePC.all).toHaveLength(1); // a link exists, so the mesh would wait for ever

    // sid 2 has no link to us and says "hi": the stale link is closed and a fresh offer starts
    await signalFrom(2, { kind: 'hi' });
    expect(FakePC.all).toHaveLength(2);
    expect(FakePC.all[0]!.closed).toBe(true);
    expect(FakePC.all[1]!.closed).toBe(false);
  });

  it('keeps a working link, ignores people it may not talk to, and lets the lower id do the calling', async () => {
    const { mesh, signalFrom } = setup(1);
    mesh.update(new Set([2]), new Set([2]));
    FakePC.all[0]!.connectionState = 'connected';
    await signalFrom(2, { kind: 'hi' });
    expect(FakePC.all).toHaveLength(1);

    await signalFrom(3, { kind: 'hi' }); // not allowed (e.g. outside the private room)
    expect(FakePC.all).toHaveLength(1);

    // the higher id never offers: it asks with "hi" instead
    const other = setup(5);
    other.mesh.update(new Set([2]), new Set([2]));
    expect(FakePC.all).toHaveLength(1);
    expect(other.sent).toEqual([{ t: 'rtc', to: 2, data: { kind: 'hi' } }]);
    await other.signalFrom(2, { kind: 'hi' }); // a lower id asking us to call is ignored
    expect(FakePC.all).toHaveLength(1);
  });

  it('handles signals one at a time, so a repeated answer is dropped instead of applied in the wrong state', async () => {
    // we (sid 1) offer to sid 2, and its answer reaches us twice in a row (a resend, or two offers answered)
    const { mesh, signalFrom } = setup(1);
    mesh.update(new Set([2]), new Set([2]));
    const pc = FakePC.all[0]!;
    await pc.onnegotiationneeded!();
    expect(pc.signalingState).toBe('have-local-offer');
    const answer: RtcSignal = { kind: 'sdp', type: 'answer', sdp: 'v=0' };
    void signalFrom(2, answer);
    await signalFrom(2, answer);
    await new Promise((r) => setTimeout(r, 20));
    // both used to pass the "is our offer out?" check before either was applied, and the second one threw
    expect(pc.answerTries).toBe(1);
    expect(pc.answers).toBe(1);
    expect(pc.signalingState).toBe('stable');
  });
});

describe('Mesh: who is talking', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('catches a short sound between two polls from the energy that arrived, and holds the ring a moment', async () => {
    const { mesh } = setup(1);
    mesh.update(new Set([2]), new Set([2]));
    mesh.watchLevels(true);
    await vi.advanceTimersByTimeAsync(300);
    expect(mesh.speaking.value.size).toBe(0);

    // a 20 ms beep: the level of the latest packet reads 0 at every poll, but the energy grew
    FakePC.all[0]!.energy = 0.02;
    await vi.advanceTimersByTimeAsync(100);
    expect([...mesh.speaking.value]).toEqual([2]);

    await vi.advanceTimersByTimeAsync(500);
    expect([...mesh.speaking.value]).toEqual([2]);
    await vi.advanceTimersByTimeAsync(300);
    expect(mesh.speaking.value.size).toBe(0);
    mesh.watchLevels(false);
  });
});

describe('Mesh: level polling cost', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('reads the packet level (a synchronous call into the WebRTC thread) a few times a second, not on every poll', async () => {
    const { mesh } = setup(1);
    mesh.update(new Set([2]), new Set([2]));
    mesh.watchLevels(true);
    await vi.advanceTimersByTimeAsync(3000);
    mesh.watchLevels(false);
    // 30 polls in 3 s, a packet look every 450 ms
    expect(FakePC.all[0]!.syncCalls).toBeGreaterThanOrEqual(5);
    expect(FakePC.all[0]!.syncCalls).toBeLessThanOrEqual(8);
  });

  it('looks at someone whose mic is off only once a second, after the end of their last words has come in', async () => {
    const { mesh, peers } = setup(1);
    peers.set(2, { mic: true });
    mesh.update(new Set([2]), new Set([2]));
    mesh.watchLevels(true);
    await vi.advanceTimersByTimeAsync(300);
    const pc = FakePC.all[0]!;
    expect(pc.statsCalls).toBe(3);

    // the house says "mic off" while the last syllable is still on its way: it is heard at the normal pace
    peers.set(2, { mic: false });
    pc.energy = 0.0002;
    await vi.advanceTimersByTimeAsync(100);
    expect([...mesh.speaking.value]).toEqual([2]);
    await vi.advanceTimersByTimeAsync(1400);
    expect(pc.statsCalls).toBe(3 + 15);
    expect(mesh.speaking.value.size).toBe(0);

    // from then on: a look a second, and no packet level at all
    const sync = pc.syncCalls;
    await vi.advanceTimersByTimeAsync(2000);
    expect(FakePC.all).toHaveLength(1);
    expect(pc.statsCalls).toBe(3 + 15 + 2);
    expect(pc.syncCalls).toBe(sync);
    expect(mesh.speaking.value.size).toBe(0);

    // the mic comes back on and a short word arrives before the next look: it counts against one look ago, as before
    peers.set(2, { mic: true });
    pc.energy += 0.0002;
    await vi.advanceTimersByTimeAsync(100);
    expect([...mesh.speaking.value]).toEqual([2]);
    mesh.watchLevels(false);
  });

  it('still hears someone the house wrongly says is muted (their tab is hidden), and then measures them as usual', async () => {
    const { mesh, peers } = setup(1);
    peers.set(2, { mic: false });
    mesh.update(new Set([2]), new Set([2]));
    mesh.watchLevels(true);
    await vi.advanceTimersByTimeAsync(2500);
    const pc = FakePC.all[0]!;
    expect(mesh.speaking.value.size).toBe(0);
    const calls = pc.statsCalls;

    // they talk: the next rare look, within a second, hears it ...
    pc.energy = 0.01;
    let waited = 0;
    while (!mesh.speaking.value.has(2) && waited < 1000) {
      await vi.advanceTimersByTimeAsync(100);
      waited += 100;
    }
    expect([...mesh.speaking.value]).toEqual([2]);
    expect(pc.statsCalls - calls).toBe(1);
    // ... and from then on they are read ten times a second again
    const then = pc.statsCalls;
    pc.energy = 0.02;
    await vi.advanceTimersByTimeAsync(500);
    expect(pc.statsCalls - then).toBe(5);
    expect([...mesh.speaking.value]).toEqual([2]);
    mesh.watchLevels(false);
  });

  it('waits for a slow stats read instead of starting another on top of it', async () => {
    const { mesh } = setup(1);
    mesh.update(new Set([2]), new Set([2]));
    const pc = FakePC.all[0]!;
    pc.statsDelay = 350;
    mesh.watchLevels(true);
    await vi.advanceTimersByTimeAsync(1000);
    mesh.watchLevels(false);
    // a read takes 350 ms: looks at 100, 500 and 900 ms start one, the looks in between find one under way
    expect(pc.statsCalls).toBe(3);
  });

  it('asks the report for the audio entry by the id it had last time, and walks it again only when that id is gone', async () => {
    const { mesh } = setup(1);
    mesh.update(new Set([2]), new Set([2]));
    const pc = FakePC.all[0]!;
    mesh.watchLevels(true);
    await vi.advanceTimersByTimeAsync(1000);
    expect(pc.statsCalls).toBe(10);
    expect(pc.walks).toBe(1);
    mesh.watchLevels(false);
  });
});

describe('Mesh: a link that drops in the middle of a talk', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const drop = (pc: FakePC, st: RTCPeerConnectionState) => {
    pc.connectionState = st;
    (pc.onconnectionstatechange as () => void)();
  };
  const offer = (fp: string): RtcSignal => ({
    kind: 'sdp',
    type: 'offer',
    sdp: `v=0\r\na=fingerprint:sha-256 ${fp}\r\n`,
  });

  it('the offerer rebuilds a link that stays down, and leaves one that comes back by itself', async () => {
    const { mesh } = setup(1);
    mesh.update(new Set([2]), new Set([2]));
    const first = FakePC.all[0]!;
    drop(first, 'connected');

    // a short blip: back before the wait is over, nothing is rebuilt
    drop(first, 'disconnected');
    await vi.advanceTimersByTimeAsync(RECOVER_MS - 500);
    drop(first, 'connected');
    await vi.advanceTimersByTimeAsync(RECOVER_MS);
    expect(FakePC.all).toHaveLength(1);

    // down for good: a fresh connection replaces it
    drop(first, 'disconnected');
    await vi.advanceTimersByTimeAsync(RECOVER_MS);
    expect(FakePC.all).toHaveLength(2);
    expect(first.closed).toBe(true);

    // "failed" rebuilds at once, but not twice within a few seconds
    const second = FakePC.all[1]!;
    drop(second, 'failed');
    await vi.advanceTimersByTimeAsync(10);
    expect(FakePC.all).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(5000);
    expect(FakePC.all).toHaveLength(3);
    expect(second.closed).toBe(true);
  });

  it('a "hi" right after our own rebuild does not start a third connection', async () => {
    const { mesh, house } = setup(1);
    mesh.update(new Set([2]), new Set([2]));
    drop(FakePC.all[0]!, 'disconnected');
    await vi.advanceTimersByTimeAsync(RECOVER_MS);
    expect(FakePC.all).toHaveLength(2);
    house.onRtc!(2, { kind: 'hi' });
    await vi.advanceTimersByTimeAsync(5);
    expect(FakePC.all).toHaveLength(2);
  });

  it('the answerer asks for a rebuild and takes the new connection in place of the old one', async () => {
    const { mesh, sent, house } = setup(5);
    mesh.update(new Set([2]), new Set([2]));
    sent.length = 0;
    house.onRtc!(2, offer('AA'));
    await vi.advanceTimersByTimeAsync(5);
    const old = FakePC.all[0]!;
    // a link still coming up (two people opened the mic at once) renegotiates in place, even from a new connection
    house.onRtc!(2, offer('CC'));
    await vi.advanceTimersByTimeAsync(5);
    expect(FakePC.all).toHaveLength(1);
    house.onRtc!(2, offer('AA'));
    await vi.advanceTimersByTimeAsync(5);
    drop(old, 'connected');

    // the same connection renegotiating keeps the link
    house.onRtc!(2, offer('AA'));
    await vi.advanceTimersByTimeAsync(5);
    expect(FakePC.all).toHaveLength(1);

    // down: after the wait it asks the offerer (the lower id) to call again
    drop(old, 'disconnected');
    sent.length = 0;
    await vi.advanceTimersByTimeAsync(RECOVER_MS);
    expect(sent).toContainEqual({ t: 'rtc', to: 2, data: { kind: 'hi' } });

    // the offer of the new connection replaces the old link
    house.onRtc!(2, offer('BB'));
    await vi.advanceTimersByTimeAsync(5);
    expect(FakePC.all).toHaveLength(2);
    expect(old.closed).toBe(true);
    expect(FakePC.all[1]!.closed).toBe(false);
  });
});

describe('Mesh: connection generations and links stuck connecting', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const sig = async (house: { onRtc?: (f: number, d: RtcSignal) => void }, from: number, data: RtcSignal) => {
    house.onRtc!(from, data);
    await vi.advanceTimersByTimeAsync(5);
  };
  /** The browser would fire this once the transceivers are added. */
  const negotiate = async (pc: FakePC) => {
    pc.onnegotiationneeded!();
    await vi.advanceTimersByTimeAsync(5);
  };
  const sdp = (type: 'offer' | 'answer', gen?: number): RtcSignal => ({
    kind: 'sdp',
    type,
    sdp: 'v=0\r\na=fingerprint:sha-256 AA\r\n',
    ...(gen === undefined ? {} : { gen }),
  });
  const ice = (gen?: number): RtcSignal => ({
    kind: 'ice',
    candidate: { candidate: 'candidate:1 1 udp 1 1.2.3.4 5 typ host' },
    ...(gen === undefined ? {} : { gen }),
  });
  const gensSent = (sent: OutMsg[], kind: string) =>
    sent.flatMap((m) => (m.t === 'rtc' && m.data.kind === kind ? [(m.data as { gen?: number }).gen] : []));

  it('the offerer puts one generation on its offer, and the answerer adopts it on its answer', async () => {
    const off = setup(1);
    off.mesh.update(new Set([2]), new Set([2]));
    await negotiate(FakePC.all[0]!);
    const [g] = gensSent(off.sent, 'sdp');
    expect(g).toBeGreaterThan(0);

    FakePC.all.length = 0;
    const ans = setup(5);
    ans.mesh.update(new Set([2]), new Set([2]));
    ans.sent.length = 0;
    await sig(ans.house, 2, sdp('offer', 777));
    expect(gensSent(ans.sent, 'sdp')).toEqual([777]);
  });

  it('a stale answer or candidate (old generation) is ignored by the new link; the right one is taken', async () => {
    const { mesh, sent, house } = setup(1);
    mesh.update(new Set([2]), new Set([2]));
    const first = FakePC.all[0]!;
    await negotiate(first);
    const [g1] = gensSent(sent, 'sdp');
    // the link is rebuilt (the peer asked again after our offer got lost)
    first.connectionState = 'connecting';
    await vi.advanceTimersByTimeAsync(REBUILD_WAIT);
    const second = FakePC.all[1]!;
    expect(first.closed).toBe(true);
    await negotiate(second);
    const g2 = gensSent(sent, 'sdp').at(-1);
    expect(g2).not.toBe(g1);
    const add = vi.spyOn(second, 'addIceCandidate');
    second.remoteDescription = null;

    await sig(house, 2, sdp('answer', g1));
    expect(second.answerTries).toBe(0);
    await sig(house, 2, ice(g1));
    expect(second.remoteDescription).toBeNull();
    expect(add).not.toHaveBeenCalled();

    await sig(house, 2, sdp('answer', g2));
    expect(second.answers).toBe(1);
    await sig(house, 2, ice(g2));
    expect(add).toHaveBeenCalledTimes(1);
    // a bye of the dropped connection does not close the new one
    await sig(house, 2, { kind: 'bye', gen: g1 });
    expect(second.closed).toBe(false);
  });

  it('an offer with a new generation replaces the link we hold, and a stale candidate never reaches the new pc', async () => {
    const { mesh, house } = setup(5);
    mesh.update(new Set([2]), new Set([2]));
    await sig(house, 2, sdp('offer', 10));
    const old = FakePC.all[0]!;
    expect(old.closed).toBe(false);
    await sig(house, 2, sdp('offer', 11));
    expect(old.closed).toBe(true);
    expect(FakePC.all).toHaveLength(2);
    const fresh = FakePC.all[1]!;
    const add = vi.spyOn(fresh, 'addIceCandidate');
    await sig(house, 2, ice(10));
    expect(add).not.toHaveBeenCalled();
    await sig(house, 2, ice(11));
    expect(add).toHaveBeenCalledTimes(1);
    // the same generation renegotiating keeps the link
    await sig(house, 2, sdp('offer', 11));
    expect(FakePC.all).toHaveLength(2);
  });

  it('signals without a generation (an older client) still work', async () => {
    const off = setup(1);
    off.mesh.update(new Set([2]), new Set([2]));
    const pc = FakePC.all[0]!;
    await negotiate(pc);
    await sig(off.house, 2, sdp('answer'));
    expect(pc.answers).toBe(1);
    const add = vi.spyOn(pc, 'addIceCandidate');
    await sig(off.house, 2, ice());
    expect(add).toHaveBeenCalledTimes(1);

    FakePC.all.length = 0;
    const ans = setup(5);
    ans.mesh.update(new Set([2]), new Set([2]));
    ans.sent.length = 0;
    await sig(ans.house, 2, sdp('offer'));
    expect(FakePC.all).toHaveLength(1);
    expect(gensSent(ans.sent, 'sdp')).toEqual([undefined]);
    await sig(ans.house, 2, ice());
    expect(FakePC.all[0]!.remoteDescription).toBeTruthy();
  });

  it('an offerer link stuck connecting is rebuilt after the timeout, with a longer wait each time', async () => {
    const { mesh } = setup(1);
    mesh.update(new Set([2]), new Set([2]));
    FakePC.all[0]!.connectionState = 'connecting';

    await vi.advanceTimersByTimeAsync(CONNECT_MS[0] - 100);
    expect(FakePC.all).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(200);
    expect(FakePC.all).toHaveLength(2);
    expect(FakePC.all[0]!.closed).toBe(true);

    // second attempt waits longer
    await vi.advanceTimersByTimeAsync(CONNECT_MS[0] + 100);
    expect(FakePC.all).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(CONNECT_MS[1] - CONNECT_MS[0]);
    expect(FakePC.all).toHaveLength(3);

    // then the longest wait, and it stays there
    await vi.advanceTimersByTimeAsync(CONNECT_MS[1] + 100);
    expect(FakePC.all).toHaveLength(3);
    await vi.advanceTimersByTimeAsync(CONNECT_MS[2] - CONNECT_MS[1]);
    expect(FakePC.all).toHaveLength(4);
    await vi.advanceTimersByTimeAsync(CONNECT_MS[2] + 100);
    expect(FakePC.all).toHaveLength(5);
  });

  it('a link that connects is left alone, and the wait starts over for the next one', async () => {
    const { mesh } = setup(1);
    mesh.update(new Set([2]), new Set([2]));
    const pc = FakePC.all[0]!;
    pc.connectionState = 'connected';
    (pc.onconnectionstatechange as () => void)();
    await vi.advanceTimersByTimeAsync(CONNECT_MS[2] * 2);
    expect(FakePC.all).toHaveLength(1);
  });

  it('the answerer of a stuck link asks the offerer to call again (and again later if nothing comes)', async () => {
    const { mesh, sent, house } = setup(5);
    mesh.update(new Set([2]), new Set([2]));
    await sig(house, 2, sdp('offer', 3));
    FakePC.all[0]!.connectionState = 'connecting';
    sent.length = 0;
    await vi.advanceTimersByTimeAsync(CONNECT_MS[0] + 10);
    expect(sent.filter((m) => m.t === 'rtc' && m.data.kind === 'hi')).toHaveLength(1);
    expect(FakePC.all).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(CONNECT_MS[1] + 10);
    expect(sent.filter((m) => m.t === 'rtc' && m.data.kind === 'hi')).toHaveLength(2);
  });

  describe('quiet healing', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('tells a house that takes them the media bytes of its links once a minute, and only what moved', async () => {
      const { mesh, sent, house } = setup(1);
      house.net = true;
      mesh.heal();
      await vi.advanceTimersByTimeAsync(0);
      expect(sent.filter((m) => m.t === 'net')).toEqual([]);
      mesh.update(new Set([2]), new Set([2]));
      FakePC.all[0]!.connectionState = 'connected';
      FakePC.all[0]!.stats = new Map([['o', { type: 'outbound-rtp', id: 'o', kind: 'audio', bytesSent: 500 }]]);
      mesh.heal();
      await vi.advanceTimersByTimeAsync(0);
      expect(sent.filter((m) => m.t === 'net')).toEqual([]);
      await vi.advanceTimersByTimeAsync(NET_MS);
      expect(sent.filter((m) => m.t === 'net')).toEqual([{ t: 'net', p2p: { audio: [500, 0] } }]);
      await vi.advanceTimersByTimeAsync(NET_MS);
      expect(sent.filter((m) => m.t === 'net')).toHaveLength(1);
    });

    it('plays a voice again when the system pauses it', () => {
      class FakeAudio extends EventTarget {
        static all: FakeAudio[] = [];
        autoplay = false;
        muted = false;
        volume = 1;
        srcObject: unknown = null;
        paused = true;
        plays = 0;
        constructor() {
          super();
          FakeAudio.all.push(this);
        }
        play() {
          this.plays++;
          return Promise.resolve();
        }
        remove() {}
      }
      vi.stubGlobal('Audio', FakeAudio);
      const { mesh } = setup(1);
      mesh.update(new Set([2]), new Set([2]));
      FakePC.all[0]!.connectionState = 'connected'; // a link that works is not rebuilt meanwhile
      const el = FakeAudio.all[0]!;
      el.srcObject = {}; // the voice has arrived
      el.dispatchEvent(new Event('pause')); // the system paused it (a call, another app took the speakers)
      expect(el.plays).toBe(1);
      vi.advanceTimersByTime(5100); // the quiet look every few seconds finds it still paused as well
      expect(el.plays).toBeGreaterThan(1);
      mesh.closeAll();
    });

    it('gives a sender its mic track again when the first replaceTrack failed', async () => {
      const { mesh, media } = setup(1);
      mesh.update(new Set([2]), new Set([2]));
      FakePC.all[0]!.connectionState = 'connected';
      const tx = FakePC.all[0]!.getTransceivers()[0] as {
        sender: { track: unknown; replaceTrack: (t: unknown) => Promise<void> };
      };
      let fail = true;
      tx.sender.replaceTrack = async (t) => {
        if (fail) throw new Error('InvalidModificationError');
        tx.sender.track = t;
      };
      const mic = { kind: 'audio' };
      media.micTrack = mic as never;
      media.onTracks?.(); // the world announces a new mic track: the swap fails
      await vi.advanceTimersByTimeAsync(10);
      expect(tx.sender.track).toBeNull();
      fail = false;
      await vi.advanceTimersByTimeAsync(5100); // the quiet look puts it right
      expect(tx.sender.track).toBe(mic);
      mesh.closeAll();
    });
  });

  it('knows which peers it holds a link to', () => {
    const { mesh } = setup(1);
    mesh.update(new Set([2, 3]), new Set([2, 3]));
    expect([...mesh.linked()].sort()).toEqual([2, 3]);
  });
});

/** Long enough for the first stuck-link timeout and the rebuild gap. */
const REBUILD_WAIT = CONNECT_MS[0] + 10;

describe('Mesh: what each link carries', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // happy-dom's own stream (an audio element takes nothing else), remembering the tracks it was made with
    const Real = MediaStream;
    vi.stubGlobal(
      'MediaStream',
      class extends Real {
        constructor(readonly tracks: unknown[]) {
          super();
        }
      },
    );
  });
  // the stubbed MediaStream goes with the other globals after each test
  afterEach(() => vi.useRealTimers());
  const sig = async (house: { onRtc?: (f: number, d: RtcSignal) => void }, from: number, data: RtcSignal) => {
    house.onRtc!(from, data);
    await vi.advanceTimersByTimeAsync(5);
  };
  /** The audio elements of the newest mesh, in the order its links were made. */
  const audios = () => [...document.querySelectorAll('.rtc-audio')].at(-1)!.querySelectorAll('audio');
  const ice = { candidate: 'candidate:1 1 udp 1 1.2.3.4 5 typ host' };

  it('logs first playback once and local coverage without sending diagnostics', async () => {
    localStorage.setItem('tw-voicecheck', '1');
    const log = vi.spyOn(console, 'info').mockImplementation(() => {});
    const send = vi.fn();
    vi.stubGlobal('fetch', send);
    const { mesh } = setup(1);
    try {
      const voices = new Set([2]);
      mesh.update(voices, voices);
      mesh.expectVoices(voices);
      const audio = audios()[0]!;
      audio.srcObject = new MediaStream([]);
      audio.muted = true;
      audio.dispatchEvent(new Event('playing'));
      await vi.advanceTimersByTimeAsync(200);
      audio.muted = false;
      audio.dispatchEvent(new Event('playing'));
      audio.dispatchEvent(new Event('playing'));
      expect(log.mock.calls.filter(([, line]) => String(line).includes('first-playback-ms'))).toEqual([
        ['[voice]', expect.stringContaining('first-playback-ms mesh 200')],
      ]);
      await vi.advanceTimersByTimeAsync(4800);
      expect(log).toHaveBeenCalledWith(
        '[voice]',
        expect.stringContaining('voice-coverage expected 1 missing 1 missingMs 5000'),
      );
      expect(send).not.toHaveBeenCalled();
    } finally {
      mesh.closeAll();
      localStorage.removeItem('tw-voicecheck');
      log.mockRestore();
    }
  });

  it('samples expected voices even without a link, excluding new, muted and departed peers', async () => {
    const { mesh, house } = setup(1);
    const send = vi.fn(async () => new Response());
    vi.stubGlobal('fetch', send);
    house.quality = true;
    const voices = new Set([2, 3, 4]);
    mesh.setDeafened(true);
    mesh.setTalkers(new Set([2, 3]));
    expect(mesh.expectVoices(voices)).toBe(0);
    await vi.advanceTimersByTimeAsync(1000);
    mesh.heal();
    house.onLeave!(3);
    voices.delete(3);
    await vi.advanceTimersByTimeAsync(3999);
    expect(send).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(mesh.expectVoices(voices)).toBe(1);
    expect(send).toHaveBeenCalledWith(
      '/api/quality',
      expect.objectContaining({
        body: JSON.stringify({ kind: 'coverage', expected: 1, missing: 1, missingMs: 5000 }),
      }),
    );
    await vi.advanceTimersByTimeAsync(59999);
    expect(send).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(send).toHaveBeenLastCalledWith(
      '/api/quality',
      expect.objectContaining({
        body: JSON.stringify({ kind: 'coverage', expected: 1, missing: 1, missingMs: 65000 }),
      }),
    );
    mesh.setDeafened(false);
    house.onReset!();
    expect(mesh.expectVoices(voices)).toBe(0);
    mesh.expectVoices(new Set());
    await vi.advanceTimersByTimeAsync(60000);
    expect(send).toHaveBeenCalledTimes(2);
    mesh.closeAll();
  });

  it('starts a fresh grace period after a hidden tab resumes and does not sample a disabled deployment', async () => {
    const { mesh } = setup(1);
    const send = vi.fn(async () => new Response());
    vi.stubGlobal('fetch', send);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    const voices = new Set([2]);
    try {
      mesh.expectVoices(voices);
      await vi.advanceTimersByTimeAsync(5000);
      expect(mesh.expectVoices(voices)).toBe(1);
      hidden.mockReturnValue(true);
      expect(mesh.expectVoices(voices)).toBe(0);
      await vi.advanceTimersByTimeAsync(65000);
      hidden.mockReturnValue(false);
      expect(mesh.expectVoices(voices)).toBe(0);
      expect(send).not.toHaveBeenCalled();
    } finally {
      hidden.mockRestore();
      mesh.closeAll();
    }
  });

  it('measures playback and stopped RTP without treating a quiet mic or missing counters as lost audio', async () => {
    const { mesh } = setup(1);
    const speakers = new Set([2]);
    mesh.update(speakers, speakers);
    const pc = FakePC.all[0]!;
    pc.connectionState = 'connected';
    const tx = pc.getTransceivers()[0] as RTCRtpTransceiver;
    Object.assign(tx.receiver, { track: { id: 'mic', readyState: 'live', enabled: true, muted: false } });
    const audio = audios()[0]!;
    audio.srcObject = new MediaStream([]);
    Object.defineProperty(audio, 'paused', { value: false });
    const counter = {
      type: 'inbound-rtp',
      kind: 'audio',
      trackIdentifier: 'mic',
      bytesReceived: 100,
      totalAudioEnergy: 0,
    };
    pc.stats.set('in', counter);
    mesh.expectVoices(speakers);
    await vi.advanceTimersByTimeAsync(10000);
    expect(mesh.expectVoices(speakers)).toBe(0);
    await vi.advanceTimersByTimeAsync(5000);
    expect(mesh.expectVoices(speakers)).toBe(1);
    counter.bytesReceived++;
    await vi.advanceTimersByTimeAsync(5000);
    expect(mesh.expectVoices(speakers)).toBe(0);
    pc.stats.clear();
    await vi.advanceTimersByTimeAsync(15000);
    expect(mesh.expectVoices(speakers)).toBe(0);
    audio.volume = 0;
    await vi.advanceTimersByTimeAsync(5000);
    expect(mesh.expectVoices(speakers)).toBe(1);
    mesh.setDeafened(true);
    expect(mesh.expectVoices(speakers)).toBe(0);
    mesh.closeAll();
  });

  it('says bye to someone who may no longer be heard, and drops the link of someone who left without one', () => {
    const { mesh, sent, house } = setup(1);
    mesh.update(new Set([2]), new Set([2]));
    expect(mesh.remote.value.get(2)).toEqual({ cam: null, screen: null, connected: false });
    mesh.update(new Set(), new Set());
    expect(FakePC.all[0]!.closed).toBe(true);
    expect(sent.at(-1)).toMatchObject({ t: 'rtc', to: 2, data: { kind: 'bye' } });
    expect(mesh.remote.value.has(2)).toBe(false);
    expect(audios()).toHaveLength(0);

    mesh.update(new Set([2]), new Set([2]));
    sent.length = 0;
    house.onLeave!(2);
    expect(FakePC.all[1]!.closed).toBe(true);
    expect(sent).toEqual([]);
  });

  it('a bye from the peer closes the link without answering', async () => {
    const { mesh, sent, house } = setup(1);
    mesh.update(new Set([2]), new Set([2]));
    sent.length = 0;
    await sig(house, 2, { kind: 'bye' });
    expect(FakePC.all[0]!.closed).toBe(true);
    expect(sent).toEqual([]);
  });

  it('scales every voice by the friends master volume, for links made before and after it moves', async () => {
    const { friendsVolume } = await import('../src/lib/mixer');
    try {
      const { mesh } = setup(1);
      mesh.update(new Set([2, 3]), new Set([2, 3]));
      mesh.setVolume(2, 0.8);
      mesh.setVolume(3, 0.5);
      friendsVolume.value = 0.5;
      expect([...audios()].map((a) => a.volume)).toEqual([0.4, 0.25]);
      // a nearer friend (the world sets a new nearness) keeps the master on top
      mesh.setVolume(2, 1);
      expect([...audios()][0]!.volume).toBe(0.5);
      // a link made now starts at the master level
      mesh.update(new Set([2, 3, 4]), new Set([2, 3, 4]));
      expect([...audios()][2]!.volume).toBe(0.5);
      friendsVolume.value = 1;
      expect([...audios()].map((a) => a.volume)).toEqual([1, 0.5, 1]);
      const all = [...audios()];
      mesh.closeAll();
      friendsVolume.value = 0;
      // a closed mesh no longer follows the slider
      expect(all.map((a) => a.volume)).toEqual([1, 0.5, 1]);
    } finally {
      friendsVolume.value = 1;
    }
  });

  it('carries a voice louder than an element can go through a Web Audio gain, and falls back without one', async () => {
    const { friendsVolume } = await import('../src/lib/mixer');
    const gains: { gain: { value: number } }[] = [];
    const taps: { stream: unknown; to?: unknown; off: boolean }[] = [];
    class FakeCtx {
      destination = {};
      createGain() {
        const g = { gain: { value: 1 }, connect: (n: unknown) => n, disconnect() {} };
        gains.push(g);
        return g;
      }
      // a remote stream is tapped as a stream: createMediaElementSource would be silent for it in Chrome
      createMediaStreamSource(stream: unknown) {
        const t = { stream, to: undefined as unknown, off: false };
        taps.push(t);
        return {
          connect: (n: unknown) => {
            t.to = n;
            return n;
          },
          disconnect: () => {
            t.off = true;
          },
        };
      }
      resume() {
        return Promise.resolve();
      }
      close() {
        return Promise.resolve();
      }
    }
    vi.stubGlobal('AudioContext', FakeCtx);
    try {
      const { mesh } = setup(1);
      mesh.update(new Set([2, 3]), new Set([2, 3]));
      mesh.setVolume(3, 0.5);
      const [near, far] = [...audios()];
      const stream = { getAudioTracks: () => [{}] };
      Object.defineProperty(near, 'srcObject', { value: stream, configurable: true, writable: true });
      Object.defineProperty(far, 'srcObject', {
        value: { getAudioTracks: () => [{}] },
        configurable: true,
        writable: true,
      });
      friendsVolume.value = 1.6;
      // the near friend (1 x 1.6) is boosted from its stream; the element plays at 0 only to keep the stream flowing.
      // The far one (0.8) needs no boost.
      expect(taps.map((t) => t.stream)).toEqual([stream]);
      expect(taps[0]!.to).toBe(gains.at(-1));
      expect(gains.at(-1)!.gain.value).toBe(1.6);
      expect([near!.volume, far!.volume]).toEqual([0, 0.8]);
      // deafen silences the boosted path too, and hearing again restores it
      mesh.setDeafened(true);
      expect(gains.at(-1)!.gain.value).toBe(0);
      mesh.setDeafened(false);
      expect(gains.at(-1)!.gain.value).toBe(1.6);
      friendsVolume.value = 0;
      expect(gains.at(-1)!.gain.value).toBe(0);
      friendsVolume.value = 0.5;
      expect(gains.at(-1)!.gain.value).toBe(0.5);
      expect(far!.volume).toBe(0.25);
      // a new stream on the same link is tapped again, and the old tap let go
      const next = { getAudioTracks: () => [{}] };
      Object.defineProperty(near, 'srcObject', { value: next, configurable: true, writable: true });
      friendsVolume.value = 0.6;
      expect(taps.map((t) => [t.stream === next, t.off])).toEqual([
        [false, true],
        [true, false],
      ]);
      mesh.closeAll();
    } finally {
      friendsVolume.value = 1;
      vi.unstubAllGlobals();
    }
  });

  it('keeps an element volume at 1 when there is no Web Audio to boost with', async () => {
    const { friendsVolume } = await import('../src/lib/mixer');
    vi.stubGlobal('AudioContext', undefined);
    try {
      const { mesh } = setup(1);
      mesh.update(new Set([2]), new Set([2]));
      friendsVolume.value = 2;
      expect([...audios()].map((a) => a.volume)).toEqual([1]);
    } finally {
      friendsVolume.value = 1;
      vi.unstubAllGlobals();
    }
  });

  it('sets each voice volume within 0..1, and deafens everyone but my talk partners', () => {
    const { mesh } = setup(1);
    mesh.update(new Set([2, 3]), new Set([2, 3]));
    const [a2, a3] = audios();
    mesh.setVolume(2, 1.5);
    mesh.setVolume(3, -1);
    mesh.setVolume(9, 0.5);
    expect([a2!.volume, a3!.volume]).toEqual([1, 0]);
    mesh.setDeafened(true);
    expect(mesh.deafened).toBe(true);
    expect([a2!.muted, a3!.muted]).toEqual([true, true]);
    mesh.setTalkers(new Set([3]));
    expect([a2!.muted, a3!.muted]).toEqual([true, false]);
    // a link made while deafened starts muted unless it is a talk partner
    mesh.update(new Set([2, 3, 4]), new Set([2, 3, 4]));
    expect(audios()[2]!.muted).toBe(true);
    mesh.setDeafened(true, true);
    mesh.setTalkers(new Set([2, 3]));
    expect([...audios()].map((a) => a.muted)).toEqual([true, true, true]);
    mesh.setDeafened(true);
    expect([...audios()].map((a) => a.muted)).toEqual([false, false, true]);
    mesh.setTalkers(new Set([3]));
    mesh.setDeafened(false);
    expect([...audios()].map((a) => a.muted)).toEqual([false, false, false]);
  });

  it('starts every voice from a click (autoplay can be blocked before one)', () => {
    const { mesh } = setup(1);
    mesh.update(new Set([2, 3]), new Set([2, 3]));
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    mesh.resumeAudio();
    expect(play).toHaveBeenCalledTimes(2);
    play.mockRestore();
  });

  it('sends its ICE candidates with the link generation, and an end of candidates as null', async () => {
    const { mesh, sent } = setup(1);
    mesh.update(new Set([2]), new Set([2]));
    const pc = FakePC.all[0]!;
    await pc.onnegotiationneeded!();
    const gen = (sent.find((m) => m.t === 'rtc' && m.data.kind === 'sdp') as { data: { gen: number } }).data.gen;
    const onIce = pc.onicecandidate as (e: { candidate: { toJSON(): unknown } | null }) => void;
    onIce({ candidate: { toJSON: () => ice } });
    onIce({ candidate: null });
    expect(sent.slice(-2)).toEqual([
      { t: 'rtc', to: 2, data: { kind: 'ice', candidate: ice, gen } },
      { t: 'rtc', to: 2, data: { kind: 'ice', candidate: null, gen } },
    ]);
  });

  it('keeps candidates that come before the answer and adds them once it is in', async () => {
    const { mesh, house } = setup(1);
    mesh.update(new Set([2]), new Set([2]));
    const pc = FakePC.all[0]!;
    await pc.onnegotiationneeded!();
    const add = vi.spyOn(pc, 'addIceCandidate');
    await sig(house, 2, { kind: 'ice', candidate: ice });
    await sig(house, 2, { kind: 'ice', candidate: null });
    expect(add).not.toHaveBeenCalled();
    await sig(house, 2, { kind: 'sdp', type: 'answer', sdp: 'v=0' });
    expect(add).toHaveBeenCalledExactlyOnceWith(ice);
  });

  it('ignores an answer on a link it did not offer', async () => {
    const { mesh, house } = setup(5);
    mesh.update(new Set([2]), new Set([2]));
    await sig(house, 2, { kind: 'sdp', type: 'offer', sdp: 'v=0' });
    const pc = FakePC.all[0]!;
    await sig(house, 2, { kind: 'sdp', type: 'answer', sdp: 'v=0' });
    expect(pc.answerTries).toBe(0);
    // and an offer from someone it may not hear is never answered
    await sig(house, 7, { kind: 'sdp', type: 'offer', sdp: 'v=0' });
    expect(FakePC.all).toHaveLength(1);
  });

  it('puts the incoming voice in its audio element, and the camera and screen in the remote list', () => {
    const { mesh } = setup(1);
    mesh.update(new Set([2]), new Set([2]));
    const pc = FakePC.all[0]!;
    const tx = pc.getTransceivers();
    const onTrack = pc.ontrack as (e: { transceiver: unknown; track: unknown }) => void;
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    onTrack({ transceiver: tx[0], track: 'voice' });
    onTrack({ transceiver: tx[1], track: 'camera' });
    onTrack({ transceiver: tx[2], track: 'screen' });
    expect((audios()[0]!.srcObject as unknown as { tracks: unknown[] }).tracks).toEqual(['voice']);
    expect(play).toHaveBeenCalledOnce();
    const r = mesh.remote.value.get(2)!;
    expect((r.cam as unknown as { tracks: unknown[] }).tracks).toEqual(['camera']);
    expect((r.screen as unknown as { tracks: unknown[] }).tracks).toEqual(['screen']);
    pc.connectionState = 'connected';
    (pc.onconnectionstatechange as () => void)();
    expect(mesh.remote.value.get(2)?.connected).toBe(true);
    play.mockRestore();
  });

  it('hands my microphone, camera and screen to every link when they change', () => {
    const { mesh, media } = setup(1);
    mesh.update(new Set([2, 3]), new Set([2, 3]));
    const senders = FakePC.all.flatMap((pc) =>
      (pc.getTransceivers() as { sender: { replaceTrack: (t: unknown) => Promise<void> } }[]).map((t) => t.sender),
    );
    const spies = senders.map((s) => vi.spyOn(s, 'replaceTrack'));
    const mic = { kind: 'audio' };
    const cam = { kind: 'video' };
    Object.assign(media, { micTrack: mic, camTrack: cam, screenTrack: null });
    (media as { onTracks?: () => void }).onTracks!();
    // the screen sender holds no track and gets none: it is left alone
    expect(spies.map((s) => s.mock.calls[0]?.[0] ?? 'untouched')).toEqual([
      mic,
      cam,
      'untouched',
      mic,
      cam,
      'untouched',
    ]);
  });

  it('closes every link and leaves the page when the house is left', () => {
    const { mesh, sent } = setup(1);
    mesh.update(new Set([2, 3]), new Set([2, 3]));
    const host = [...document.querySelectorAll('.rtc-audio')].at(-1)!;
    sent.length = 0;
    mesh.closeAll();
    expect(FakePC.all.every((pc) => pc.closed)).toBe(true);
    expect(sent.map((m) => m.t === 'rtc' && [m.to, m.data.kind])).toEqual([
      [2, 'bye'],
      [3, 'bye'],
    ]);
    expect(host.isConnected).toBe(false);
    expect(mesh.remote.value.size).toBe(0);
  });
});

describe('Mesh teardown', () => {
  it('discards queued requests after the remote peer or this client leaves', async () => {
    const { mesh, house, media } = setup(1);
    mesh.update(new Set(), new Set([2, 3]));
    house.onRtc!(2, { kind: 'hi' });
    house.onLeave!(2);
    await Promise.resolve();
    expect(FakePC.all).toHaveLength(0);
    house.onRtc!(3, { kind: 'hi' });
    mesh.closeAll();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(FakePC.all).toHaveLength(0);
    expect(house.onRtc).toBeUndefined();
    expect(house.onLeave).toBeUndefined();
    expect(media.onTracks).toBeUndefined();
  });

  it('does not send a pending offer or retain callbacks after losing permission to hear a peer', async () => {
    const { mesh, sent } = setup(1);
    mesh.update(new Set([2]), new Set([2]));
    const pc = FakePC.all[0]!;
    const offer = pc.onnegotiationneeded!();
    mesh.update(new Set(), new Set());
    await offer;
    expect(sent.map((m) => m.t === 'rtc' && m.data.kind)).toEqual(['bye']);
    expect([pc.ontrack, pc.onicecandidate, pc.onconnectionstatechange, pc.onnegotiationneeded]).toEqual([
      null,
      null,
      null,
      null,
    ]);
    mesh.closeAll();
  });

  it('does not answer an in-flight offer after leaving a voice zone', async () => {
    vi.useFakeTimers();
    const { mesh, sent, house } = setup(2);
    try {
      mesh.update(new Set(), new Set([1]));
      house.onRtc!(1, { kind: 'sdp', type: 'offer', sdp: 'v=0' });
      await Promise.resolve();
      expect(FakePC.all).toHaveLength(1);
      mesh.update(new Set(), new Set());
      await vi.advanceTimersByTimeAsync(10);
      expect(sent.map((m) => m.t === 'rtc' && m.data.kind)).toEqual(['bye']);
    } finally {
      mesh.closeAll();
      vi.useRealTimers();
    }
  });

  it('drops stale offerer links on reconnect with a higher sid so the peer offer is answered instead of deadlocking', async () => {
    const { mesh, sent, signalFrom, house } = setup(1);
    mesh.update(new Set([2]), new Set([2]));
    const first = FakePC.all[0]!;
    first.connectionState = 'connected';

    // Our WebSocket reconnected and got sid 3 (> peer sid 2): peer 2 now offers to us.
    house.sid.value = 3;
    house.onReset!();
    expect(first.closed).toBe(true);
    expect(sent).toEqual([]);
    // Re-authorize from the fresh welcome roster before accepting an offer for the new session.
    await signalFrom(2, { kind: 'sdp', type: 'offer', sdp: 'v=0', gen: 98 });
    expect(FakePC.all).toHaveLength(1);
    mesh.update(new Set(), new Set([2]));
    await signalFrom(2, { kind: 'sdp', type: 'offer', sdp: 'v=0', gen: 99 });
    await new Promise((r) => setTimeout(r, 10));
    expect(FakePC.all).toHaveLength(2);
    expect(sent).toContainEqual({ t: 'rtc', to: 2, data: { kind: 'sdp', type: 'answer', sdp: 'v=0', gen: 99 } });
    mesh.closeAll();
  });

  it('replaces a stale offerer link if an offer arrives after our sid grew past the peer sid', async () => {
    const { mesh, sent, signalFrom, house } = setup(1);
    mesh.update(new Set([2]), new Set([2]));
    const first = FakePC.all[0]!;
    first.connectionState = 'connected';

    // Defense-in-depth: even if onReset did not fire, peer 2 is now the lower sid and its offer must be accepted.
    house.sid.value = 3;
    await signalFrom(2, { kind: 'sdp', type: 'offer', sdp: 'v=0', gen: 77 });
    await new Promise((r) => setTimeout(r, 10));
    expect(first.closed).toBe(true);
    expect(FakePC.all).toHaveLength(2);
    expect(sent).toContainEqual({ t: 'rtc', to: 2, data: { kind: 'sdp', type: 'answer', sdp: 'v=0', gen: 77 } });
    mesh.closeAll();
  });
});
