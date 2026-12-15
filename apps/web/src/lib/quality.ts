type Quality = { kind: 'voice'; sfu: boolean; jitter: number } | { kind: 'ready'; ms: number; reconnect: boolean };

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
    report.forEach((r) => {
      if (
        r.type === 'inbound-rtp' &&
        (r.kind ?? r.mediaType) === 'audio' &&
        r.packetsReceived > 0 &&
        Number.isFinite(r.jitter) &&
        r.jitter >= 0
      ) {
        n++;
        sum += r.jitter;
      }
    });
    if (n && pc.connectionState === 'connected')
      sendQuality({ kind: 'voice', sfu, jitter: Math.min(5000, Math.round((sum * 1000) / n)) });
  } catch {
    // The link may close during the read.
  }
}
