import { describe, expect, it } from 'vitest';
import { meshKinds, type TrafficPart, trafficSince } from '../src/lib/traffic';

/** A connection whose stats report is a plain map, as the browser's RTCStatsReport behaves for these reads. */
function pc(entries: Record<string, Record<string, unknown>>, fail = false) {
  const stats = new Map(Object.entries(entries).map(([id, e]) => [id, { id, ...e }]));
  return {
    stats,
    getStats: async () => {
      if (fail) throw new Error('closed');
      return stats;
    },
  } as unknown as RTCPeerConnection & { stats: Map<string, Record<string, unknown>> };
}
const route = (local: string, remote: string) => ({
  t: { type: 'transport', selectedCandidatePairId: 'pair' },
  pair: { type: 'candidate-pair', localCandidateId: 'l', remoteCandidateId: 'r' },
  l: { type: 'local-candidate', candidateType: local },
  r: { type: 'remote-candidate', candidateType: remote },
});

describe('traffic since the last report', () => {
  it('sums bytes by path and kind, then reports only what moved', async () => {
    const direct = pc({
      ...route('host', 'srflx'),
      o1: { type: 'outbound-rtp', kind: 'audio', mid: '0', bytesSent: 100 },
      i1: { type: 'inbound-rtp', kind: 'video', mid: '1', bytesReceived: 300 },
      i2: { type: 'inbound-rtp', kind: 'video', mid: '2', bytesReceived: 50 },
      bad: { type: 'inbound-rtp', kind: 'audio', bytesReceived: Number.NaN },
      codec: { type: 'codec' },
    });
    const relayed = pc({ ...route('relay', 'host'), o: { type: 'outbound-rtp', mediaType: 'video', bytesSent: 7 } });
    const unrouted = pc({ o: { type: 'outbound-rtp', kind: 'audio', bytesSent: 1 } });
    const sfu = pc({
      o: { type: 'outbound-rtp', kind: 'video', mid: '3', bytesSent: 5_000_000_000 },
      i: { type: 'inbound-rtp', kind: 'audio', bytesReceived: 40 },
    });
    const parts: TrafficPart[] = [
      {
        pc: direct,
        sfu: false,
        kinds: new Map([
          ['0', 'audio'],
          ['1', 'video'],
          ['2', 'screen'],
        ]),
      },
      { pc: relayed, sfu: false, kinds: new Map() },
      { pc: unrouted, sfu: false, kinds: new Map() },
      { pc: sfu, sfu: true, kinds: new Map([['3', 'screen']]) },
      { pc: pc({}, true), sfu: false, kinds: new Map() },
    ];
    expect(await trafficSince(parts)).toEqual({
      p2p: { audio: [101, 0], video: [0, 300], screen: [0, 50] },
      turn: { video: [7, 0] },
      sfu: { screen: [4_000_000_000, 0], audio: [0, 40] },
    });
    expect(await trafficSince(parts)).toEqual({});
    direct.stats.get('o1')!.bytesSent = 160;
    // a counter that went back (a new stream under the same id) is taken as the new start
    sfu.stats.get('i')!.bytesReceived = 10;
    expect(await trafficSince(parts)).toEqual({ p2p: { audio: [60, 0] } });
  });

  it('names the transceivers of a direct link in the order they were made', () => {
    const link = {
      getTransceivers: () => [{ mid: '0' }, { mid: '1' }, { mid: null }, { mid: '9' }],
    } as unknown as RTCPeerConnection;
    expect([...meshKinds(link)]).toEqual([
      ['0', 'audio'],
      ['1', 'video'],
    ]);
  });
});
