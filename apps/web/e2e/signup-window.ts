import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

// The CI shard runs one worker at a time. Playwright can replace that process while
// the same Worker and its per-IP limit are still live. The output directory is
// shared across replacements and cleared by Playwright for the next invocation.
const WINDOW_MS = 60_000;
const BUDGET = 26; // Keep four slots for direct profile requests and click timing.

export async function reserveGuest(dir: string, now = Date.now, sleep: (ms: number) => Promise<void> = delay) {
  mkdirSync(dir, { recursive: true });
  const path = join(dir, '.guest-times.json');
  for (;;) {
    // No await between reading and reserving: concurrent guests from one test
    // cannot claim the same slot. Persist only timestamps, never profile data.
    const time = now();
    const history: number[] = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : [];
    const active = history.filter((at) => at + WINDOW_MS > time);
    if (active.length < BUDGET) {
      writeFileSync(path, JSON.stringify([...active, time]));
      return;
    }
    await sleep(active[0]! + WINDOW_MS - time);
  }
}
