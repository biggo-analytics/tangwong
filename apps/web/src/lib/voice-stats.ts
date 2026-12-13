type AudioCounters = { bytes: number; energy: number };

/** The diagnostics panel needs only candidate types, never addresses, server URLs or the raw stats. */
function pathLabel(report: RTCStatsReport, pairId: string) {
  const stats = report as unknown as ReadonlyMap<
    string,
    {
      type: string;
      localCandidateId: string;
      remoteCandidateId: string;
      candidateType?: string;
      protocol?: string;
      relayProtocol?: string;
      currentRoundTripTime?: number;
    }
  >;
  const pair = stats.get(pairId);
  if (pair?.type !== 'candidate-pair') return 'path=?';
  const local = stats.get(pair.localCandidateId);
  const remote = stats.get(pair.remoteCandidateId);
  const type = (s?: string) => (s && ['host', 'srflx', 'prflx', 'relay'].includes(s) ? s : '?');
  const protocol = (s?: string) => (s && ['udp', 'tcp', 'tls'].includes(s) ? s : '?');
  const via = local?.candidateType === 'relay' ? ` turn=${protocol(local.relayProtocol)}` : '';
  const rtt = pair.currentRoundTripTime;
  const ms = typeof rtt === 'number' && Number.isFinite(rtt) && rtt >= 0 ? Math.round(1000 * rtt) : '?';
  return `path=${type(local?.candidateType)}→${type(remote?.candidateType)}/${protocol(local?.protocol)}${via} rtt=${ms}ms`;
}

/** One stats snapshot per connection per diagnostics tick. An SFU can carry several callers on the same PC. */
export async function voiceStats(pc: RTCPeerConnection) {
  const byMid = new Map<string, AudioCounters>();
  const byTrack = new Map<string, AudioCounters>();
  let path = 'path=?';
  try {
    const report = await pc.getStats();
    const selected = new Set<string>();
    report.forEach((s) => {
      if (s.type === 'transport' && s.selectedCandidatePairId) selected.add(s.selectedCandidatePairId);
      if (s.type !== 'inbound-rtp' || (s.kind ?? s.mediaType) !== 'audio') return;
      const counters = { bytes: s.bytesReceived ?? 0, energy: s.totalAudioEnergy ?? 0 };
      if (s.mid != null) byMid.set(s.mid, counters);
      if (s.trackIdentifier) byTrack.set(s.trackIdentifier, counters);
    });
    // A nominated pair can be stale after a network change. Show only the selected path, when unambiguous.
    if (selected.size === 1) path = pathLabel(report, selected.values().next().value!);
  } catch {
    // A link may disappear during a read, or have no stats support.
  }
  return {
    path,
    audio: (transceiver?: RTCRtpTransceiver) =>
      transceiver &&
      (byTrack.get(transceiver.receiver.track.id) ??
        (transceiver.mid !== null ? byMid.get(transceiver.mid) : undefined)),
  };
}
