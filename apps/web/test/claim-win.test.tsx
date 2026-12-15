import { CLAIM_AFTER_MS } from '@tangwong/games';
import type { TableSummary } from '@tangwong/protocol';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { ClaimWin, claimWinAt } from '../src/games/board/ClaimWin';

const summary = (players: TableSummary['players']) => ({ players }) as TableSummary;
const seats = [{ id: 'me' }, { id: 'them' }];
const base = { seats, you: 0, playing: true, unlimited: true };
const away = (awayAt: number) =>
  summary([
    { name: 'ฉัน', bot: false, uid: 'me' },
    { name: 'เขา', bot: false, uid: 'them', away: true, awayAt },
  ]);

it('the claim opens five minutes after the other side went away, and only for a seated person in a round with no limit', () => {
  expect(claimWinAt({ ...base, summary: away(1000) })).toBe(1000 + CLAIM_AFTER_MS);
  // nobody away, a bot, or my own seat do not count
  expect(claimWinAt({ ...base, summary: summary([{ name: 'เขา', bot: false, uid: 'them' }]) })).toBeNull();
  expect(claimWinAt({ ...base, summary: summary([{ name: 'เขา', bot: true, uid: 'them', awayAt: 5 }]) })).toBeNull();
  expect(
    claimWinAt({ ...base, summary: summary([{ name: 'ฉัน', bot: false, uid: 'me', away: true, awayAt: 5 }]) }),
  ).toBeNull();
  expect(claimWinAt({ ...base, summary: undefined })).toBeNull();
  // a time limit (the table moves for them), no round, or a spectator
  expect(claimWinAt({ ...base, summary: away(1000), unlimited: false })).toBeNull();
  expect(claimWinAt({ ...base, summary: away(1000), playing: false })).toBeNull();
  expect(claimWinAt({ ...base, summary: away(1000), you: null })).toBeNull();
});

const root = document.createElement('div');
afterEach(async () => {
  await act(() => {
    render(null, root);
  });
  vi.useRealTimers();
});

const onClaim = vi.fn();
const Probe = (p: Parameters<typeof claimWinAt>[0]) => h(ClaimWin, { ...p, onClaim });

it('the button turns on by itself when the five minutes are up, and goes when they come back', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(10_000_000);
  const start = Date.now() - 4 * 60_000;
  await act(() => render(h(Probe, { ...base, summary: away(start) }), root));
  expect(root.textContent).toBe('');
  await act(async () => {
    await vi.advanceTimersByTimeAsync(60_000 + 100);
  });
  expect(root.textContent).toBe('ขอชนะ (อีกฝั่งหายไปเกิน 5 นาที)');
  await act(() => render(h(Probe, { ...base, summary: summary([{ name: 'เขา', bot: false, uid: 'them' }]) }), root));
  expect(root.textContent).toBe('');
});
