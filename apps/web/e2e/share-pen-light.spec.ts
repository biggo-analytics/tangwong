import { expect, test } from '@playwright/test';
import { closePeople, pickRoomItem, skipScreenShareOnLinuxWebkit, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('the pen button on a shared screen in a light-mode meeting keeps its colours, also when drawing is off', async ({
  browser,
}) => {
  skipScreenShareOnLinuxWebkit();
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านปากกาสว่าง');
  for (const p of [a, b]) await p.emulateMedia({ colorScheme: 'light' });
  for (const p of [a, b]) await pickRoomItem(p.locator('.meetcard'), 'ประชุมออนไลน์');
  const roomA = a.getByRole('region', { name: 'ห้องประชุม', exact: true });
  const room = b.getByRole('region', { name: 'ห้องประชุม', exact: true });
  await roomA.getByRole('button', { name: 'แชร์จอ', exact: true }).click();
  const pen = room.locator('.stage').getByRole('button', { name: 'วาดบนจอ' });
  await expect(pen).toBeEnabled({ timeout: 60_000 });
  // a pen that is white on white cannot be read: its fill must differ from its text, and from the card white
  const colours = () =>
    pen.evaluate((e) => {
      const s = getComputedStyle(e);
      return { bg: s.backgroundColor, ink: s.color };
    });
  const open = await colours();
  expect(open.bg).not.toBe(open.ink);
  expect(open.bg).not.toBe('rgb(255, 255, 255)');
  // the sharer turns drawing off: the button is disabled but still reads
  await roomA.getByLabel('ให้คนอื่นวาดได้').uncheck();
  await expect(pen).toBeDisabled();
  const closed = await colours();
  expect(closed.bg).not.toBe(closed.ink);
  expect(closed.bg).not.toBe('rgb(255, 255, 255)');
  expect(Number(await pen.evaluate((e) => getComputedStyle(e).opacity))).toBeGreaterThanOrEqual(0.7);
  expect(errors).toEqual([]);
});
