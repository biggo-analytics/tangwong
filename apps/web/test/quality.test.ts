import { afterEach, expect, it, vi } from 'vitest';
import { sampleVoice, sendQuality, sendVoiceCoverage } from '../src/lib/quality';

afterEach(() => vi.unstubAllGlobals());
it('reports only bounded totals for incoming voices, even if none connected', () => {
  const request = vi.fn().mockResolvedValue(new Response());
  vi.stubGlobal('fetch', request);
  sendVoiceCoverage(0, 0);
  sendVoiceCoverage(50, 0);
  sendVoiceCoverage(2.5, 1);
  sendVoiceCoverage(2, -1);
  sendVoiceCoverage(2, 0.5);
  sendVoiceCoverage(2, 3);
  sendVoiceCoverage(3, 0, 1);
  sendVoiceCoverage(3, 2, -1);
  sendVoiceCoverage(3, 2, 0.5);
  sendVoiceCoverage(3, 2, 2 * 86_400_000 + 1);
  sendVoiceCoverage(49, 49, 49 * 86_400_000);
  sendVoiceCoverage(49, 0, 0);
  sendVoiceCoverage(3, 3);
  expect(request.mock.calls.map(([path, options]) => [path, JSON.parse(options.body)])).toEqual([
    ['/api/quality', { kind: 'coverage', expected: 49, missing: 49, missingMs: 49 * 86_400_000 }],
    ['/api/quality', { kind: 'coverage', expected: 49, missing: 0, missingMs: 0 }],
    ['/api/quality', { kind: 'coverage', expected: 3, missing: 3 }],
  ]);
});

it('sends only bounded voice counters for a connected receiver', async () => {
  const request = vi.fn().mockResolvedValue(new Response());
  vi.stubGlobal('fetch', request);
  const pc = {
    connectionState: 'connected',
    getStats: async () => [
      { type: 'inbound-rtp', kind: 'audio', packetsReceived: 4, jitter: 0.012, address: 'private' },
      { type: 'inbound-rtp', mediaType: 'audio', packetsReceived: 1, jitter: 0.026 },
      { type: 'inbound-rtp', kind: 'video', packetsReceived: 4, jitter: 1 },
      { type: 'inbound-rtp', kind: 'audio', packetsReceived: 0, jitter: 1 },
    ],
  } as unknown as RTCPeerConnection;
  await sampleVoice(pc, true);
  expect(request).toHaveBeenCalledTimes(1);
  expect(JSON.parse(request.mock.calls[0]![1].body)).toEqual({ kind: 'voice', sfu: true, jitter: 19 });
  const report = new Map([
    ['transport', { type: 'transport', selectedCandidatePairId: 'selected' }],
    ['selected', { type: 'candidate-pair', currentRoundTripTime: 0.035 }],
    ['stale', { type: 'candidate-pair', currentRoundTripTime: 10 }],
    ['link', { type: 'inbound-rtp', kind: 'audio', jitter: 0.003, packetsReceived: 98, packetsLost: 2 }],
  ]);
  await sampleVoice({ ...pc, getStats: async () => report as unknown as RTCStatsReport }, false);
  expect(JSON.parse(request.mock.calls[1]![1].body)).toEqual({
    kind: 'voice',
    sfu: false,
    jitter: 3,
    rtt: 35,
    lossBps: 200,
  });
  await sampleVoice({ ...pc, connectionState: 'closed' }, false);
  await sampleVoice({ getStats: () => Promise.reject() } as unknown as RTCPeerConnection, false);
  expect(request).toHaveBeenCalledTimes(2);
  request.mockRejectedValueOnce(new Error('offline'));
  sendQuality({ kind: 'ready', reconnect: true, ms: 100 });
});
