import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

type Pcs = { __pcs: RTCPeerConnection[] };

/** A peer connection made from index `from` on that has connected. */
const connectedSince = (p: Page, from: number) =>
  p.waitForFunction(
    (n) => (window as unknown as Pcs).__pcs.slice(n).some((pc) => pc.connectionState === 'connected'),
    from,
    { timeout: 30_000 },
  );

test('a friend who reconnects can call me back while my tab is hidden', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านแท็บซ่อน');
  await a.getByRole('button', { name: 'ไมค์', exact: true }).click();
  await b.getByRole('button', { name: 'ไมค์', exact: true }).click();
  await Promise.all([connectedSince(a, 0), connectedSince(b, 0)]);
  const hearing = await b.locator('#wc').getAttribute('data-hearing');
  expect(hearing).not.toBe('');

  // B switches to another tab: the browser stops giving it animation frames
  const before = await b.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    window.requestAnimationFrame = () => 0;
    return (window as unknown as Pcs).__pcs.length;
  });

  // A's page reloads (a new connection to the house, so a new sid) and opens the mic again
  await a.reload();
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  const mic = a.getByRole('button', { name: 'ไมค์', exact: true });
  if ((await mic.getAttribute('aria-pressed')) !== 'true') await mic.click();

  // B, still hidden, takes the new call and hears A again
  await connectedSince(b, before);
  await expect(b.locator('#wc')).not.toHaveAttribute('data-hearing', hearing!);
  await expect(b.locator('#wc')).not.toHaveAttribute('data-hearing', '');
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});
