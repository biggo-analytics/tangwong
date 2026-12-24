import { STALE_MS } from '@tangwong/protocol';
import { it } from 'vitest';
import { staleTabs } from '../src/presence-rust';
import { compare } from './compare';

it('compares the complete tab sweep including identifier mapping and owned results', () => {
  const now = 2_000_000;
  const lone = 900_000;
  for (const count of [10, 20, 50]) {
    const tabs = Array.from({ length: count }, (_, ws) => ({
      ws,
      p: { uid: String(ws % Math.floor(count / 2)), seen: ws * 1_000 },
    }));
    const ping = (i: number) => (i % 11 === 0 ? undefined : now - (count - i) * 25_000);
    const last = (i: number) => Math.max(ping(i) ?? 0, tabs[i]!.p.seen);
    const checksum = (a: number[]) => a.reduce((sum, x) => sum * 1.02 + x, 0);
    compare(
      `stale tabs, ${count} connections`,
      Math.floor(100000 / count),
      () =>
        checksum(
          tabs
            .filter(({ ws, p }) => {
              if (ping(ws) === undefined) return false;
              const mine = last(ws);
              const fresher = tabs.some((t) => t.ws !== ws && t.p.uid === p.uid && last(t.ws) > mine);
              return now - mine > (fresher ? STALE_MS : lone);
            })
            .map((t) => t.ws),
        ),
      () => checksum(staleTabs(tabs, now, lone, ping)),
    );
  }
});
