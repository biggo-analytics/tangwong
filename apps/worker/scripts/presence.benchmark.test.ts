import { STALE_MS } from '@tangwong/protocol';
import { it } from 'vitest';
import { emptyMeetings, staleTabs } from '../src/presence-rust';
import { type Days, sumUsage } from '../src/usage';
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

it('measures the lock sweep with one existing snapshot including room indexing', () => {
  for (const n of [1, 10, 41]) {
    const rooms = Array.from({ length: n }, (_, i) => (i === 0 ? 'meet' : `rm${i}`));
    const peers = Array.from({ length: 50 }, (_, i) => ({ p: { zone: i % 3 ? 'meet' : `rm${i}` } }));
    compare(
      `empty locks vs Set, ${n} rooms`,
      5000,
      () => {
        const used = new Set(peers.map(({ p }) => p.zone));
        return rooms.filter((zone) => !used.has(zone)).length;
      },
      () => emptyMeetings(peers, rooms).length,
    );
  }
});

it('measures adding up the open tabs of a house by person and day, without the SQLite writes', () => {
  const now = Date.UTC(2026, 11, 23, 17, 0, 15);
  const day = 86_400_000;
  const midnight = Date.UTC(2026, 11, 23, 17);
  const checksum = ({ people, media }: ReturnType<typeof sumUsage>) => {
    let seconds = media.micSec + media.camSec + media.shareSec;
    for (const days of people.values())
      for (const values of days.values()) for (const n of Object.values(values)) seconds += n;
    return seconds;
  };
  for (const n of [1, 10, 50]) {
    const tabs = Array.from({ length: n }, (_, i) => ({
      from: now - 1000 * (i + 1) - 500,
      flags: i % 8,
      uid: String(i % 7),
      keys: ['z.meeting', 'talk'],
    }));
    compare(
      `usage flush, ${n} connections`,
      Math.floor(24000 / n),
      () => {
        const people = new Map<string, Days>();
        const media = { micSec: 0, camSec: 0, shareSec: 0 };
        for (const { uid, from, keys, flags } of tabs) {
          const days: Days = people.get(uid) ?? new Map();
          people.set(uid, days);
          for (let at = from < midnight ? midnight - day : midnight; at < now; at += day) {
            const part = Math.round((Math.min(now, at + day) - Math.max(from, at)) / 1000);
            if (!part) continue;
            const values = days.get(at) ?? {};
            for (const key of keys) values[key] = (values[key] ?? 0) + part;
            days.set(at, values);
          }
          const sec = Math.round((now - from) / 1000);
          if (flags & 1) media.micSec += sec;
          if (flags & 2) media.camSec += sec;
          if (flags & 4) media.shareSec += sec;
        }
        return checksum({ people, media });
      },
      () => checksum(sumUsage(tabs, now)),
    );
  }
});
