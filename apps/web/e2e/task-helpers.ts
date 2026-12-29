import { expect, type Locator, type Page } from '@playwright/test';

/** The task boards, from the house's own menu. */
export async function openTasks(p: Page) {
  await p.locator('.rail-btn', { hasText: 'งาน' }).first().click();
  await expect(p.locator('.tk')).toBeVisible();
}

/** A new board. The plain Kanban one unless another ready-made board is asked for (`null` keeps what is chosen already). */
export async function newBoard(p: Page, name: string, member?: string, kit: string | null = 'Kanban') {
  await p.getByRole('button', { name: '+ สร้างบอร์ดใหม่' }).click();
  await p.getByLabel('ชื่อบอร์ด').fill(name);
  if (kit) await p.locator('.tk-kit', { hasText: kit }).click();
  if (member) {
    await p.getByText('ชวนคนเข้าบอร์ด').click();
    await p.locator('.tk-sheet .tk-pitem', { hasText: member }).first().locator('.tk-pmain').click();
  }
  await p.getByRole('button', { name: 'สร้าง', exact: true }).click();
  await expect(p.locator('.tk-ttl', { hasText: name })).toBeVisible();
}

/** Cards at the end of a column: the box stays open after Enter, so one opening does for all of them. */
export async function addCards(col: Locator, ...titles: string[]) {
  await col.getByRole('button', { name: '+ เพิ่มการ์ด' }).click();
  const box = col.getByLabel('ชื่อการ์ด', { exact: true });
  for (const t of titles) {
    await box.fill(t);
    await box.press('Enter');
    await expect(col.locator('.tk-open').filter({ hasText: t }).last()).toBeVisible();
    await expect(box).toHaveValue('');
  }
  await box.press('Escape');
  await expect(box).toHaveCount(0);
}

/** A column of the board, by its name. */
export const column = (p: Page, name: string) => p.getByRole('region', { name, exact: true });
/** The names of the cards in a column, top to bottom. */
export const titles = (col: Locator) => col.locator('.tk-open');

/** Carries a card (or whatever is pressed) with the mouse and lets go at a point of the target. */
export async function carry(p: Page, from: Locator, to: Locator, at: 'top' | 'bottom' = 'top') {
  await from.scrollIntoViewIfNeeded();
  const a = await from.boundingBox();
  const b = await to.boundingBox();
  if (!a || !b) throw new Error('not on the screen');
  const [x, y] = [a.x + a.width / 2, a.y + a.height / 2];
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x + 14, y + 4);
  await expect(p.locator('.tk-ghost')).toHaveCount(1);
  await p.mouse.move(b.x + b.width / 2, at === 'top' ? b.y + 14 : b.y + b.height - 6, { steps: 8 });
  await p.mouse.up();
  await expect(p.locator('.tk-ghost')).toHaveCount(0);
}
