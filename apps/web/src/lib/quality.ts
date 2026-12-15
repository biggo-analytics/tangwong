type Quality =
  | { kind: 'voice'; sfu: boolean; jitter: number; rtt?: number; lossBps?: number }
  | { kind: 'ready'; ms: number; reconnect: boolean };

/** Opted-in deployments only. No addresses, peer IDs, paths, tracks, media or raw reports. */
export function sendQuality(value: Quality) {
  void fetch('/api/quality', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(value),
    redirect: 'error',
    referrerPolicy: 'no-referrer',
  }).catch(() => undefined);
}

export async function sampleVoice(pc: RTCPeerConnection, sfu: boolean) {
  try {
    const report = await pc.getStats();
    let sum = 0,
      n = 0;
    const selected = new Set<string>();
    let lost = 0,
      received = 0;
    report.forEach((r) => {
      if (r.type === 'transport' && r.selectedCandidatePairId) selected.add(r.selectedCandidatePairId);
      if (
        r.type === 'inbound-rtp' &&
        (r.kind ?? r.mediaType) === 'audio' &&
        r.packetsReceived > 0 &&
        Number.isFinite(r.jitter) &&
        r.jitter >= 0
      ) {
        if (Number.isSafeInteger(r.packetsLost) && r.packetsLost >= 0 && Number.isSafeInteger(r.packetsReceived)) {
          lost += r.packetsLost;
          received += r.packetsReceived;
        }
        n++;
        sum += r.jitter;
      }
    });
    if (!n || pc.connectionState !== 'connected') return;
    const pair = selected.size === 1 ? report.get([...selected][0]!) : null;
    const rtt = pair?.type === 'candidate-pair' ? pair.currentRoundTripTime : undefined;
    sendQuality({
      kind: 'voice',
      sfu,
      jitter: Math.min(5000, Math.round((sum * 1000) / n)),
      rtt: Number.isFinite(rtt) && rtt >= 0 ? Math.min(60000, Math.round(rtt * 1000)) : undefined,
      lossBps: received ? Math.round((10000 * lost) / (lost + received)) : undefined,
    });
  } catch {
    // The link may close during the read.
  }
}
