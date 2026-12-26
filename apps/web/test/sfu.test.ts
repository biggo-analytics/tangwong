import { signal } from '@preact/signals';
import type { SfuMessage, SfuRequest, SfuRoom } from '@tangwong/protocol';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { HouseSession } from '../src/lib/house';
import type { LocalMedia } from '../src/lib/media';
import { SfuClient, subscriptions } from '../src/lib/sfu';

const room: SfuRoom = {
  scope: 'meet',
  epoch: 12,
  members: Array.from({ length: 50 }, (_, i) => ({ sid: i + 1, rev: 13, kinds: ['screen', 'cam', 'mic'] })),
};
it('subscribes to all other voices while bounding cameras and shared screens, prioritizing the pinned speaker', () => {
  const tracks = subscriptions(room, 1, 50);
  expect(tracks.some((t) => t.sid === 1)).toBe(false);
  expect(tracks.filter((t) => t.kind === 'mic')).toHaveLength(49);
  expect(tracks.filter((t) => t.kind === 'cam')).toHaveLength(8);
  expect(tracks.filter((t) => t.kind === 'screen')).toHaveLength(4);
  expect(tracks[0]?.sid).toBe(50);
});

class PC extends EventTarget {
  static all: PC[] = [];
  connectionState = 'connected';
  iceGatheringState = 'complete';
  localDescription = { sdp: 'offer' };
  txs: {
    mid: string;
    receiver: { track: { kind: string } };
    sender: { track: unknown; replaceTrack: (t: unknown) => Promise<void> };
    stop: () => void;
  }[] = [];
  constructor() {
    super();
    PC.all.push(this);
  }
  getTransceivers() {
    return this.txs;
  }
  addTransceiver(track: { kind: string }) {
    const sender = {
      track: track as unknown,
      replaceTrack: async (t: unknown) => {
        sender.track = t;
      },
    };
    const tr = { mid: String(this.txs.length), sender, receiver: { track }, stop: vi.fn() };
    this.txs.push(tr);
    return tr;
  }
  async setLocalDescription() {}
  async setRemoteDescription(d: { type: string; sdp: string }) {
    if (d.type === 'offer') for (const kind of d.sdp.split(',')) this.addTransceiver({ kind });
  }
  close() {
    this.connectionState = 'closed';
  }
}

function setup(retryReceiver = false) {
  let fail = false;
  const sent: SfuRequest['action'][] = [];
  const sink = vi.fn();
  const house = {
    sid: signal(1),
    open: true,
    onSfu: undefined as ((m: SfuMessage) => void) | undefined,
    send: (m: SfuRequest) => {
      sent.push(m.action);
      const tracks = m.action.op === 'pull' ? m.action.tracks : [];
      if (retryReceiver && m.action.op === 'pull') {
        retryReceiver = false;
        house.onSfu?.({ v: 1, t: 'sfu.result', req: m.req, ok: false, retryReceiver: true });
        return;
      }
      house.onSfu?.({
        v: 1,
        t: 'sfu.result',
        req: m.req,
        ok: !fail,
        sdp: tracks.length ? tracks.map((t) => (t.kind === 'mic' ? 'audio' : 'video')).join(',') : 'answer',
        mids: tracks.map((_, i) => String((PC.all.at(-1)?.txs.length ?? 0) + i)),
      });
    },
  };
  const media = {
    mic: signal(true),
    micTrack: { kind: 'audio' },
    camTrack: null as { kind: string } | null,
    screenTrack: null as { kind: string } | null,
  };
  const sfu = new SfuClient(house as unknown as HouseSession, media as unknown as LocalMedia, () => [], sink);
  const join = (r: SfuRoom | null = room) => house.onSfu!({ v: 1, t: 'sfu.room', room: r });
  return {
    sfu,
    sink,
    sent,
    join,
    media,
    fail: () => {
      fail = true;
    },
  };
}
beforeEach(() => {
  PC.all = [];
  vi.useFakeTimers();
  vi.stubGlobal('RTCPeerConnection', PC);
  vi.stubGlobal(
    'MediaStream',
    class {
      constructor(public tracks: unknown[]) {}
    },
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('uses two connections for 50 people, serializes one batch and leaves old clients on mesh', async () => {
  const { sfu, sent, sink, join, media } = setup();
  sfu.audience('meet');
  join();
  join();
  await vi.advanceTimersByTimeAsync(150);
  expect(sfu.status.value).toBe('active');
  expect(sent.map((a) => a.op)).toEqual(['publish', 'ready', 'pull', 'answer']);
  expect(PC.all).toHaveLength(2);
  expect(sink).toHaveBeenCalledTimes(49);
  expect(sink).toHaveBeenCalledWith(
    2,
    expect.objectContaining({ mic: expect.anything(), cam: expect.anything(), screen: expect.anything() }),
  );
  const wanted = new Set([2, 3, 50, 51]);
  const allowed = new Set(wanted);
  sfu.route(wanted, allowed);
  expect([...wanted]).toEqual([51]);
  expect([...allowed]).toEqual([51]);
  media.mic.value = false;
  media.micTrack = { kind: 'audio' };
  sfu.refresh();
  await vi.advanceTimersByTimeAsync(200);
  expect(PC.all[0]!.txs[0]!.sender.track).toBe(media.micTrack);
  expect(sent).toHaveLength(4);
  join({ ...room, members: room.members.slice(0, -1) });
  expect(sink).toHaveBeenCalledWith(50, null);
  await vi.advanceTimersByTimeAsync(200);
  expect(sent.at(-1)?.op).toBe('trim');
  sfu.audience('rm2');
  expect(PC.all.every((p) => p.connectionState === 'closed')).toBe(true);
  expect(sfu.status.value).toBe('off');
  join();
  await vi.advanceTimersByTimeAsync(200);
  expect(PC.all).toHaveLength(2);
});

it('rechecks the latest membership and revisions when an answer arrives after a roster change', async () => {
  const { sfu, sink, join } = setup();
  vi.stubGlobal(
    'RTCPeerConnection',
    class extends PC {
      override async setRemoteDescription(d: { type: string; sdp: string }) {
        await super.setRemoteDescription(d);
        if (d.type === 'offer' && this.txs.length === 4) {
          join({
            ...room,
            members: [
              { sid: 3, rev: 14, kinds: ['mic'] },
              { sid: 4, rev: 13, kinds: ['mic'], trackRevs: { mic: 15 } },
              { sid: 5, rev: 13, kinds: ['mic'] },
            ],
          });
        }
      }
    },
  );
  sfu.audience('meet');
  join({ ...room, members: [2, 3, 4, 5].map((sid) => ({ sid, rev: 13, kinds: ['mic'] })) });
  await vi.advanceTimersByTimeAsync(150);
  expect(sink.mock.calls.map(([sid]) => sid)).toEqual([5]);
  await vi.advanceTimersByTimeAsync(150);
  expect(sink.mock.calls.map(([sid, peer]) => [sid, peer.mic.source.rev])).toEqual([
    [5, 13],
    [3, 14],
    [4, 15],
    [5, 13],
  ]);
  sfu.stop();
});

it('allows receive-only entry, then publishes newly enabled media and releases everything on disconnect', async () => {
  const { sfu, join, media, sent } = setup();
  media.mic.value = false;
  sfu.audience('meet');
  join();
  await vi.advanceTimersByTimeAsync(200);
  expect(PC.all).toHaveLength(1);
  expect(sent[0]?.op).toBe('ready');
  media.camTrack = { kind: 'video' };
  sfu.refresh();
  await vi.advanceTimersByTimeAsync(200);
  expect(sent.at(-2)).toMatchObject({ op: 'publish', tracks: [{ kind: 'cam' }] });
  join(null);
  expect(PC.all.every((p) => p.connectionState === 'closed')).toBe(true);
});

it('falls back to direct voice after a failed negotiation and cancels the retry when leaving', async () => {
  const { sfu, join, fail, sent } = setup();
  sfu.audience('meet');
  fail();
  join();
  await vi.advanceTimersByTimeAsync(200);
  expect(sfu.status.value).toBe('fallback');
  expect(sent.at(-1)?.op).toBe('reset');
  const wanted = new Set([2]);
  sfu.route(wanted, new Set(wanted));
  expect(wanted.size).toBe(1);
  join(null);
  await vi.advanceTimersByTimeAsync(65000);
  expect(PC.all).toHaveLength(1);
});

it('accepts a room announcement arriving before the matching room layout, and cancels on withdrawal', async () => {
  const { sfu, join, sent } = setup();
  join();
  expect(sfu.status.peek()).toBe('off');
  sfu.audience('meet');
  await vi.advanceTimersByTimeAsync(150);
  expect(sfu.status.peek()).toBe('active');
  join(null);
  const count = sent.length;
  sfu.audience('call');
  sfu.audience('meet');
  await vi.advanceTimersByTimeAsync(150);
  expect(sent).toHaveLength(count);
});

it('recovers from a partial pull without rebuilding the publishing connection', async () => {
  const { sfu, sent, join } = setup(true);
  sfu.audience('meet');
  join();
  await vi.advanceTimersByTimeAsync(400);
  expect(sent.map((x) => x.op)).toEqual(['publish', 'ready', 'pull', 'pull', 'answer']);
  expect(sfu.status.value).toBe('active');
  expect(PC.all.map((pc) => pc.connectionState)).toEqual(['connected', 'closed', 'connected']);
  sfu.stop();
});

it('defers new direct offers briefly without disconnecting a working peer or deferring an old browser indefinitely', async () => {
  const { sfu, join } = setup();
  sfu.audience('meet');
  join({ ...room, members: [], joining: [1, 2] });
  const wanted = new Set([2, 3]);
  const allowed = new Set(wanted);
  sfu.route(wanted, allowed);
  expect([...wanted]).toEqual([3]);
  expect([...allowed]).toEqual([2, 3]);
  await vi.advanceTimersByTimeAsync(2000);
  join({ ...room, members: [], joining: [1, 2] });
  await vi.advanceTimersByTimeAsync(1100);
  const retry = new Set([2]);
  sfu.route(retry, allowed);
  expect(retry.has(2)).toBe(true);
  sfu.stop();
});

it('coalesces rapid camera changes during the publish cooldown and cancels stale work on exit', async () => {
  const { sfu, join, sent, media } = setup();
  sfu.audience('meet');
  join();
  await vi.advanceTimersByTimeAsync(180);
  media.camTrack = { kind: 'video' };
  sfu.refresh();
  await vi.advanceTimersByTimeAsync(150);
  media.camTrack = null;
  sfu.refresh();
  await vi.advanceTimersByTimeAsync(500);
  const pubs = () => sent.filter((a) => a.op === 'publish');
  expect(pubs()).toHaveLength(1);
  media.camTrack = { kind: 'video' };
  sfu.refresh();
  await vi.advanceTimersByTimeAsync(200);
  expect(pubs()).toHaveLength(2);
  media.camTrack = null;
  sfu.refresh();
  await vi.advanceTimersByTimeAsync(150);
  join(null);
  await vi.advanceTimersByTimeAsync(800);
  expect(pubs()).toHaveLength(2);
  expect(sfu.status.peek()).toBe('off');
});

it('waits for ICE gathering and publisher connectivity before advertising readiness', async () => {
  vi.stubGlobal(
    'RTCPeerConnection',
    class extends PC {
      override iceGatheringState = PC.all.length === 1 ? 'gathering' : 'complete';
      override connectionState = PC.all.length === 1 ? 'connecting' : 'connected';
    },
  );
  const { join, sfu, sent } = setup();
  sfu.audience('meet');
  join();
  await vi.advanceTimersByTimeAsync(150);
  const publisher = PC.all[0]!;
  expect(sent).toHaveLength(0);
  publisher.iceGatheringState = 'complete';
  publisher.dispatchEvent(new Event('icegatheringstatechange'));
  await vi.advanceTimersByTimeAsync(100);
  expect(sent.map((a) => a.op)).toEqual(['publish']);
  publisher.connectionState = 'connected';
  publisher.dispatchEvent(new Event('connectionstatechange'));
  await vi.advanceTimersByTimeAsync(200);
  expect(sent.map((a) => a.op)).toEqual(['publish', 'ready', 'pull', 'answer']);
  expect(sfu.status.value).toBe('active');
  sfu.stop();
});

it('bounds the ICE wait and falls back when the publisher fails before it connects', async () => {
  vi.stubGlobal(
    'RTCPeerConnection',
    class extends PC {
      override iceGatheringState = 'gathering';
      override connectionState = 'connecting';
    },
  );
  const { join, sfu, sent } = setup();
  sfu.audience('meet');
  join();
  await vi.advanceTimersByTimeAsync(2200);
  expect(sent.map((a) => a.op)).toEqual(['publish']);
  const publisher = PC.all[0]!;
  publisher.connectionState = 'failed';
  publisher.dispatchEvent(new Event('connectionstatechange'));
  await vi.advanceTimersByTimeAsync(100);
  expect(sent.map((a) => a.op)).not.toContain('ready');
  expect(sfu.status.value).toBe('fallback');
  expect(publisher.connectionState).toBe('closed');
  sfu.stop();
});

it('names what each SFU transceiver carries, for the traffic report', async () => {
  const { sfu, join } = setup();
  expect(sfu.trafficParts()).toEqual([]);
  sfu.audience('meet');
  join({ ...room, members: room.members.slice(0, 2) });
  await vi.advanceTimersByTimeAsync(150);
  const [tx, rx] = sfu.trafficParts();
  expect(tx).toMatchObject({ sfu: true, kinds: new Map([['0', 'audio']]) });
  expect(rx).toMatchObject({
    sfu: true,
    kinds: new Map([
      ['0', 'screen'],
      ['1', 'video'],
      ['2', 'audio'],
    ]),
  });
});

it('keeps the same live microphone sender across camera and screen changes without idle video publications', async () => {
  const { sfu, join, media, sent } = setup();
  sfu.audience('meet');
  join({ ...room, incremental: true, members: [] });
  await vi.advanceTimersByTimeAsync(200);
  const mic = PC.all[0]!.txs[0]!;
  const update = async () => {
    sfu.refresh();
    await vi.advanceTimersByTimeAsync(1200);
    expect(PC.all).toHaveLength(1);
    expect(PC.all[0]?.connectionState).toBe('connected');
    expect(mic.stop).not.toHaveBeenCalled();
    expect(mic.sender.track).toBe(media.micTrack);
  };
  media.camTrack = { kind: 'video' };
  await update();
  expect(sent.at(-1)).toMatchObject({ op: 'extend', tracks: [{ kind: 'cam', mid: '1' }] });
  media.camTrack = null;
  media.screenTrack = { kind: 'video' };
  await update();
  expect(sent.at(-2)).toMatchObject({ op: 'withdraw', kinds: ['cam'] });
  expect(sent.at(-1)).toMatchObject({ op: 'extend', tracks: [{ kind: 'screen', mid: '2' }] });
  media.screenTrack = null;
  await update();
  expect(sent.at(-1)).toMatchObject({ op: 'withdraw', kinds: ['screen'] });
  expect(sent.map((a) => a.op)).toEqual(['publish', 'ready', 'extend', 'withdraw', 'extend', 'withdraw']);
  expect(sfu.trafficParts()[0]?.kinds).toEqual(new Map([['0', 'audio']]));
  sfu.stop();
});

it('retains a subscribed microphone through a video change and replaces a withdrawn camera even after a quick re-add', async () => {
  const { sfu, join, sink, sent } = setup();
  sfu.audience('meet');
  const mic = { sid: 2, rev: 13, kind: 'mic' };
  join({ ...room, members: [{ sid: 2, rev: 13, kinds: ['mic'] }] });
  await vi.advanceTimersByTimeAsync(200);
  const initial = sink.mock.lastCall![1].mic;
  const camera = (rev: number) =>
    join({ ...room, members: [{ sid: 2, rev, kinds: ['mic', 'cam'], trackRevs: { mic: 13 } }] });
  camera(14);
  await vi.advanceTimersByTimeAsync(200);
  expect(sent.at(-2)).toMatchObject({ op: 'pull', tracks: [{ sid: 2, rev: 14, kind: 'cam' }] });
  expect(sink.mock.lastCall![1].mic).toBe(initial);
  const oldCam = sink.mock.lastCall![1].cam;
  join({ ...room, members: [{ sid: 2, rev: 15, kinds: ['mic'], trackRevs: { mic: 13 } }] });
  camera(16);
  await vi.advanceTimersByTimeAsync(200);
  expect(sent.at(-3)).toMatchObject({ op: 'trim', mids: ['1'] });
  expect(sent.at(-2)).toMatchObject({ op: 'pull', tracks: [{ sid: 2, rev: 16, kind: 'cam' }] });
  expect(sink.mock.lastCall![1].mic).toBe(initial);
  expect(initial.source).toEqual(mic);
  expect(initial.transceiver.stop).not.toHaveBeenCalled();
  expect(oldCam.transceiver.stop).toHaveBeenCalledOnce();
  expect(sink.mock.lastCall![1].cam).not.toBe(oldCam);
  sfu.stop();
});

it('keeps the direct peer eligible until forwarded audio is unmuted and ignores late tracks on exit', async () => {
  const delayed = Object.assign(new EventTarget(), { kind: 'audio', muted: true, readyState: 'live' });
  vi.stubGlobal(
    'RTCPeerConnection',
    class extends PC {
      override async setRemoteDescription(d: { type: string; sdp: string }) {
        await super.setRemoteDescription(d);
        if (d.type === 'offer') this.txs[0]!.receiver.track = delayed;
      }
    },
  );
  const { sfu, join, sink } = setup();
  sfu.audience('meet');
  join({ ...room, members: [{ sid: 2, rev: 13, kinds: ['mic'] }] });
  await vi.advanceTimersByTimeAsync(200);
  const allowed = new Set([2]);
  sfu.route(new Set([2]), allowed);
  expect(allowed.has(2)).toBe(true);
  expect(sink).not.toHaveBeenCalled();
  delayed.muted = false;
  delayed.dispatchEvent(new Event('unmute'));
  await vi.advanceTimersByTimeAsync(200);
  sfu.route(new Set([2]), allowed);
  expect(allowed.has(2)).toBe(false);
  expect(sink).toHaveBeenCalledWith(2, expect.objectContaining({ mic: expect.anything() }));
  sfu.stop();
  delayed.dispatchEvent(new Event('unmute'));
  await vi.advanceTimersByTimeAsync(200);
  expect(sink.mock.lastCall).toEqual([2, null]);
});

it('stops forwarding during private talk and waits for that talk to end before accepting an early room offer', async () => {
  const { sfu, join, sent } = setup();
  sfu.audience('meet');
  join({ ...room, incremental: true });
  await vi.advanceTimersByTimeAsync(200);
  expect(sfu.status.peek()).toBe('active');
  sfu.audience('');
  expect(PC.all.every((pc) => pc.connectionState === 'closed')).toBe(true);
  const before = sent.length;
  join({ ...room, epoch: 99, incremental: true });
  sfu.refresh();
  await vi.advanceTimersByTimeAsync(300);
  expect(sent).toHaveLength(before);
  expect(sfu.status.peek()).toBe('off');
  sfu.audience('meet');
  await vi.advanceTimersByTimeAsync(200);
  expect(sent[before]?.op).toBe('publish');
  expect(sfu.status.peek()).toBe('active');
  sfu.stop();
});
