import { signal } from '@preact/signals';
import type { RtcSignal } from '@tangwong/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HouseSession, OutMsg } from '../src/lib/house';
import type { LocalMedia } from '../src/lib/media';
import { CONNECT_MS, Mesh, RECOVER_MS } from '../src/lib/rtc';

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
  private tx: unknown[] = [];
  constructor() {
    FakePC.all.push(this);
  }
  addTransceiver() {
    this.tx.push({
      direction: 'sendrecv',
      sender: { track: null, replaceTrack: async () => undefined },
      receiver: {
        getSynchronizationSources: () => [],
        getStats: async () => new Map([['in', { type: 'inbound-rtp', totalAudioEnergy: this.energy }]]),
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
  const house = {
    sid: signal(mySid),
    send: (m: OutMsg) => sent.push(m),
    onRtc: undefined as ((from: number, data: RtcSignal) => void) | undefined,
    onLeave: undefined as ((sid: number) => void) | undefined,
  };
  const media = { micTrack: null, camTrack: null, screenTrack: null, onTracks: undefined };
  const mesh = new Mesh(house as unknown as HouseSession, media as unknown as LocalMedia);
  const signalFrom = async (from: number, data: RtcSignal) => {
    house.onRtc!(from, data);
    await new Promise((r) => setTimeout(r, 0));
  };
  return { mesh, sent, signalFrom, house };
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
});

/** Long enough for the first stuck-link timeout and the rebuild gap. */
const REBUILD_WAIT = CONNECT_MS[0] + 10;
