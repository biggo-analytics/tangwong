// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { reserveGuest } from '../e2e/signup-window';

it('keeps one rolling guest budget across Playwright worker replacements without delaying unrelated runs', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'guest-limit-'));
  try {
    let time = 0;
    const waits: number[] = [];
    const sleep = async (ms: number) => {
      waits.push(ms);
      time += ms;
    };
    const reserve = (run: string) => reserveGuest(join(dir, run), () => time, sleep);
    await reserve('one');
    time = 1000;
    await Promise.all(Array.from({ length: 25 }, () => reserve('one')));
    await reserve('two');
    expect(waits).toEqual([]);
    time = 59000;
    await reserve('one');
    expect(waits).toEqual([1000]);
    await reserve('one');
    expect(waits).toEqual([1000, 1000]);
    time += 60000;
    await reserve('one');
    expect(waits).toEqual([1000, 1000]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
