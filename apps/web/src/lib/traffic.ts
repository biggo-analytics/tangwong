import type { NetKind, NetPath, NetReport } from '@tangwong/protocol';

/** One connection to read: the SFU's own or a direct one, and the media kind behind each of its transceivers (by mid). */
export type TrafficPart = { pc: RTCPeerConnection; sfu: boolean; kinds: Map<string, NetKind> };

/** The largest value one report may carry (the house refuses more). */
const MAX = 4_000_000_000;
/** Bytes of each stats entry at the last look, so a report carries only what moved since. */
const seen = new WeakMap<RTCPeerConnection, Map<string, number>>();

type Stat = {
  type: string;
  id: string;
  kind?: string;
  mediaType?: string;
  mid?: string;
  bytesSent?: number;
  bytesReceived?: number;
  selectedCandidatePairId?: string;
  localCandidateId?: string;
  remoteCandidateId?: string;
  candidateType?: string;
};

/** Whether the connection's chosen path goes through a TURN relay at either end. */
function relayed(stats: RTCStatsReport) {
  let pairId: string | undefined;
  stats.forEach((r: Stat) => {
    if (r.type === 'transport' && r.selectedCandidatePairId) pairId = r.selectedCandidatePairId;
  });
  const pair = pairId ? (stats.get(pairId) as Stat | undefined) : undefined;
  if (!pair) return false;
  const type = (id?: string) => (id ? (stats.get(id) as Stat | undefined)?.candidateType : undefined);
  return type(pair.localCandidateId) === 'relay' || type(pair.remoteCandidateId) === 'relay';
}

/**
 * Media bytes sent and received on these connections since the last call, by path and kind, as the browser counts them
 * (ADR 0028). Only totals leave the page: no addresses, tracks or peers. A connection that cannot be read is skipped.
 */
export async function trafficSince(parts: TrafficPart[]): Promise<NetReport> {
  const report: NetReport = {};
  for (const { pc, sfu, kinds } of parts) {
    let stats: RTCStatsReport;
    try {
      stats = await pc.getStats();
    } catch {
      continue;
    }
    const last = seen.get(pc) ?? new Map<string, number>();
    seen.set(pc, last);
    const path: NetPath = sfu ? 'sfu' : relayed(stats) ? 'turn' : 'p2p';
    stats.forEach((r: Stat) => {
      const up = r.type === 'outbound-rtp';
      if (!up && r.type !== 'inbound-rtp') return;
      const bytes = up ? r.bytesSent : r.bytesReceived;
      if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return;
      const moved = bytes - (last.get(r.id) ?? 0);
      last.set(r.id, bytes);
      if (moved <= 0) return;
      const kind: NetKind = (r.mid && kinds.get(r.mid)) || ((r.kind ?? r.mediaType) === 'audio' ? 'audio' : 'video');
      const byPath = report[path] ?? {};
      report[path] = byPath;
      const pair = byPath[kind] ?? [0, 0];
      pair[up ? 0 : 1] = Math.min(MAX, pair[up ? 0 : 1] + Math.round(moved));
      byPath[kind] = pair;
    });
  }
  return report;
}

/** A direct link's transceivers in the fixed order the offerer makes them: mic, camera, screen. */
export function meshKinds(pc: RTCPeerConnection) {
  const order: NetKind[] = ['audio', 'video', 'screen'];
  const kinds = new Map<string, NetKind>();
  pc.getTransceivers().forEach((t, i) => {
    if (t.mid && order[i]) kinds.set(t.mid, order[i]!);
  });
  return kinds;
}
