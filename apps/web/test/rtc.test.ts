import { signal } from '@preact/signals';
import type { RtcSignal } from '@tangwong/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HouseSession, OutMsg } from '../src/lib/house';
import type { LocalMedia } from '../src/lib/media';
import { Mesh } from '../src/lib/rtc';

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
  private tx: unknown[] = [];
  constructor() {
    FakePC.all.push(this);
  }
  addTransceiver() {
    this.tx.push({
      direction: 'sendrecv',
      sender: { track: null, replaceTrack: async () => undefined },
      receiver: { getSynchronizationSources: () => [] },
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
  return { mesh, sent, signalFrom };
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
