import { describe, expect, it, vi } from 'vitest';
import { voiceStats } from '../src/lib/voice-stats';

const snapshot = (rows: Record<string, object>) =>
  voiceStats({ getStats: async () => new Map(Object.entries(rows)) } as unknown as RTCPeerConnection);
const mic = (mid: string, id: string) => ({ mid, receiver: { track: { id } } }) as RTCRtpTransceiver;
const selected = {
  transport: { type: 'transport', selectedCandidatePairId: 'active' },
  active: {
    type: 'candidate-pair',
    currentRoundTripTime: 0.0446,
    localCandidateId: 'here',
    remoteCandidateId: 'there',
  },
};

describe('phone voice diagnostics', () => {
  it('takes the selected pair after a handoff, excluding stale candidates and private fields', async () => {
    const stats = await snapshot({
      old: { type: 'candidate-pair', nominated: true, state: 'succeeded', currentRoundTripTime: 1 },
      ...selected,
      here: { candidateType: 'relay', protocol: 'udp', relayProtocol: 'tls', address: 'excluded', url: 'excluded' },
      there: { candidateType: 'srflx', address: 'excluded' },
    });
    expect(stats.path).toBe('path=relay→srflx/udp turn=tls rtt=45ms');
  });

  it('keeps a zero RTT and marks unsupported values unknown without displaying them', async () => {
    const stats = await snapshot({
      ...selected,
      active: { ...selected.active, currentRoundTripTime: 0 },
      here: { candidateType: 'host', protocol: 'unexpected' },
      there: { candidateType: 'unexpected' },
    });
    expect(stats.path).toBe('path=host→?/? rtt=0ms');
    expect((await snapshot({ ...selected, active: { ...selected.active, currentRoundTripTime: -1 } })).path).toBe(
      'path=?→?/? rtt=?ms',
    );
  });

  it('does not guess a path on missing or ambiguous reports, including during a reconnect', async () => {
    expect((await snapshot({ pair: { type: 'candidate-pair', nominated: true } })).path).toBe('path=?');
    expect((await snapshot({ ...selected, other: { type: 'transport', selectedCandidatePairId: 'next' } })).path).toBe(
      'path=?',
    );
    expect((await snapshot({ transport: selected.transport })).path).toBe('path=?');
    const closed = await voiceStats({
      getStats: vi.fn().mockRejectedValue(new Error('closed')),
    } as unknown as RTCPeerConnection);
    expect(closed.path).toBe('path=?');
    expect(closed.audio(mic('0', 'missing'))).toBeUndefined();
  });

  it('matches each SFU receiver by track or mid without attributing a camera or another mic to it', async () => {
    const stats = await snapshot({
      first: { type: 'inbound-rtp', kind: 'audio', trackIdentifier: 'one', bytesReceived: 1, totalAudioEnergy: 0.5 },
      second: { type: 'inbound-rtp', mediaType: 'audio', mid: '2', bytesReceived: 15 },
      unknown: { type: 'inbound-rtp', kind: 'audio', mid: '4', totalAudioEnergy: 1 },
      camera: { type: 'inbound-rtp', kind: 'video', mid: '3', bytesReceived: 100 },
      tx: { type: 'outbound-rtp', kind: 'audio', mid: '2' },
    });
    expect(stats.audio(mic('1', 'one'))).toEqual({ bytes: 1, energy: 0.5 });
    expect(stats.audio(mic('2', 'two'))).toEqual({ bytes: 15, energy: 0 });
    expect(stats.audio(mic('3', 'camera'))).toBeUndefined();
    expect(stats.audio(mic('4', 'unknown'))?.bytes).toBeUndefined();
    expect(stats.audio()).toBeUndefined();
  });
});
