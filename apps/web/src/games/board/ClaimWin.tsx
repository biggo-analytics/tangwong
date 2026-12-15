import { CLAIM_AFTER_MS } from '@tangwong/games';
import type { TableSummary } from '@tangwong/protocol';
import { useCountdown } from '../../lib/countdown';

/**
 * When the person on the other seat has been away long enough to claim the board (ms since the epoch), or null:
 * a round with no time limit is on, I am seated, and the table reported them away (it keeps their seat mid-round).
 */
export function claimWinAt(p: {
  summary: TableSummary | undefined;
  seats: readonly ({ id: string } | null)[];
  you: number | null;
  playing: boolean;
  unlimited: boolean;
}): number | null {
  if (!p.playing || !p.unlimited || p.you === null) return null;
  const me = p.seats[p.you]?.id;
  const away = p.summary?.players.find((x) => x.awayAt !== undefined && !x.bot && x.uid !== me)?.awayAt;
  return away === undefined ? null : away + CLAIM_AFTER_MS;
}

/** The "claim the win" button: it appears by itself when the five minutes are up, and goes when they come back. */
export function ClaimWin(p: Parameters<typeof claimWinAt>[0] & { onClaim: () => void }) {
  const at = claimWinAt(p);
  const now = useCountdown(at);
  return at !== null && now >= at ? (
    <button type="button" class="btn sm primary" onClick={p.onClaim}>
      ขอชนะ (อีกฝั่งหายไปเกิน 5 นาที)
    </button>
  ) : null;
}
