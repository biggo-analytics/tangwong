import { type Browser, expect, type Page, test } from '@playwright/test';
import { closePeople, gamesTab, houseTool, onboard, person } from './helpers';

test.afterEach(closePeople);

// หาสายลับ: a party game added as a module (packages/game-spy + src/games/spy).
const NAMES = ['ต้น', 'แพรว', 'มิ้น'];

/** Three people in one fresh house: A owns it, B and C joined through an invite link. */
async function threeInHouse(browser: Browser, errors: string[]) {
  const a = await person(await browser.newContext(), errors);
  await a.goto('/');
  await onboard(a, NAMES[0]!);
  await a.getByLabel('ชื่อบ้าน').fill('บ้านหาสายลับ');
  await a.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await a.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  const invite = await a.evaluate(async () => {
    const id = location.pathname.split('/')[2];
    const r = await fetch(`/api/houses/${id}/invite`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    return ((await r.json()) as { url: string }).url;
  });
  const others: Page[] = [];
  for (const name of NAMES.slice(1)) {
    const p = await person(await browser.newContext(), errors);
    await p.goto(invite);
    await onboard(p, name);
    await expect(p.getByText('เชื่อมต่อแล้ว')).toBeVisible();
    others.push(p);
  }
  return [a, ...others] as [Page, Page, Page];
}

const tableOf = (p: Page) => p.getByRole('region', { name: 'วงหาสายลับ' });

/** Which of the three pages holds the spy's card right now (the others see the place). */
async function whoIsSpy(pages: Page[]) {
  for (const p of pages) await expect(tableOf(p).locator('[data-card-place]')).toBeVisible();
  const spy: number[] = [];
  for (const [i, p] of pages.entries())
    if ((await tableOf(p).locator('[data-card-place]').textContent())?.includes('คุณคือสายลับ')) spy.push(i);
  expect(spy).toHaveLength(1);
  return { spy: spy[0]!, crew: pages.map((_, i) => i).filter((i) => i !== spy[0]) };
}
/** The card art has been drawn (both the scene and the head chips). */
const drawn = async (p: Page) => {
  await expect(tableOf(p).locator('.spy-scene[data-ready="1"]').first()).toBeVisible();
  await p.waitForTimeout(250);
};

test('three people: setup, deal, hide and peek the card, cross out places, the spy guesses, then an accusation', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const pages = await threeInHouse(browser, errors);
  const [a] = pages;

  // the owner opens the game from the games popup (a house starts with no หาสายลับ table)
  await a.getByRole('button', { name: 'ตั้งวง', exact: true }).click();
  const popup = a.getByRole('dialog', { name: 'เกม' });
  await expect(popup.getByRole('button', { name: /^เล่นหาสายลับ/ })).toBeVisible();
  await popup.getByRole('button', { name: /^เล่นหาสายลับ/ }).click();
  await expect(tableOf(a).getByRole('heading', { name: 'วงหาสายลับ' })).toBeVisible();
  // the others find the table in the list and the popup
  for (const p of pages.slice(1)) {
    const gallery = await gamesTab(p);
    await expect(gallery.locator('article.wong', { hasText: 'วงหาสายลับ' })).toBeVisible();
    await p.keyboard.press('Escape');
    await expect(gallery).toBeHidden();
    await p.getByRole('button', { name: 'ตั้งวง', exact: true }).click();
    await p
      .getByRole('dialog', { name: 'เกม' })
      .getByRole('button', { name: /^เล่นหาสายลับ/ })
      .click();
    await expect(tableOf(p).getByRole('heading', { name: 'วงหาสายลับ' })).toBeVisible();
  }
  for (const p of pages) await tableOf(p).getByRole('button', { name: 'นั่งเล่น' }).click();
  for (const p of pages) await expect(tableOf(p).locator('.spy-chip')).toHaveCount(3);

  // setup: not enough people is explained; 20 places chosen by anybody shows for everybody
  const [b, c] = [pages[1]!, pages[2]!];
  await expect(tableOf(a).getByRole('button', { name: 'เริ่มเกม', exact: true })).toBeEnabled();
  await tableOf(b).getByRole('button', { name: '20', exact: true }).click();
  for (const p of pages) await expect(tableOf(p).locator('.spy-setup .spy-chosen b').first()).toHaveText('20');
  await expect(tableOf(a).getByRole('button', { name: '20', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await a.waitForTimeout(500);

  // deal
  await tableOf(c).getByRole('button', { name: 'เริ่มเกม', exact: true }).click();
  const { spy, crew } = await whoIsSpy(pages);
  for (const p of pages) await drawn(p);
  for (const p of pages) await expect(tableOf(p).locator('.spy-notes .spy-loc')).toHaveCount(20);
  for (const p of pages) await expect(tableOf(p).getByRole('timer')).toContainText(/[78]:\d\d/);
  const places = await Promise.all(
    crew.map(async (i) => (await tableOf(pages[i]!).locator('[data-card-place]').textContent())!),
  );
  expect(places[0]).toBe(places[1]);
  const place = places[0]!;
  // the secret place is one of the twenty in play
  await expect(tableOf(pages[spy]!).locator('.spy-notes .spy-loc', { hasText: place })).toHaveCount(1);

  // hide / peek: a tap hides, a hold shows only while held, a tap shows again
  const me = pages[crew[0]!]!;
  const card = tableOf(me).locator('.spy-gcard');
  const btn = card.locator('.gc-btn');
  await expect(card).toHaveAttribute('data-state', 'shown');
  await btn.click();
  await expect(card).toHaveAttribute('data-state', 'hidden');
  await expect(card.locator('[data-card-place]')).toHaveText('••••••');
  await expect(tableOf(me).locator('.spy-mycard .spy-fs')).toHaveText('••••••');
  await me.waitForTimeout(300);
  const box = (await btn.boundingBox())!;
  await me.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await me.mouse.down();
  await me.waitForTimeout(450);
  await expect(card).toHaveAttribute('data-state', 'shown');
  await expect(card.locator('[data-card-place]')).toHaveText(place);
  await me.mouse.up();
  await expect(card).toHaveAttribute('data-state', 'hidden');
  await btn.click();
  await expect(card).toHaveAttribute('data-state', 'shown');
  // the panel folds
  const fold = tableOf(me).locator('.spy-mycard .spy-fold');
  await fold.click();
  await expect(tableOf(me).locator('.spy-mycard .spy-fbody')).toBeHidden();
  await fold.click();
  await expect(card).toBeVisible();

  // private notes: tap to cross out; nobody else sees it
  const notes = tableOf(me).locator('.spy-notes .spy-loc');
  const other = notes.filter({ hasNotText: place });
  for (const i of [0, 1, 2, 3, 4, 5]) await other.nth(i).click();
  await expect(tableOf(me).locator('.spy-notes .spy-loc.crossed')).toHaveCount(6);
  await expect(tableOf(pages[crew[1]!]!).locator('.spy-notes .spy-loc.crossed')).toHaveCount(0);

  // round one ends with the spy's wrong guess
  const sp = pages[spy]!;
  await tableOf(sp).getByRole('button', { name: 'เปิดเผยตัวและเดาสถานที่' }).click();
  await expect(tableOf(sp).getByRole('button', { name: 'ยืนยันเดา' })).toBeDisabled();
  await tableOf(sp).locator('.spy-notes .spy-loc', { hasNotText: place }).first().click();
  await expect(tableOf(sp).getByRole('button', { name: 'ยืนยันเดา' })).toBeEnabled();
  await tableOf(sp).getByRole('button', { name: 'ยืนยันเดา' }).click();
  for (const p of pages) await expect(tableOf(p).locator('.spy-result')).toHaveAttribute('data-outcome', 'guess_wrong');
  await expect(tableOf(me).locator('.spy-result .spy-verdict')).toContainText('คุณชนะรอบนี้');
  await expect(tableOf(sp).locator('.spy-result .spy-verdict')).toContainText('คุณแพ้รอบนี้');
  await expect(tableOf(me).locator('[data-result-place]')).toHaveText(place);
  await expect(tableOf(me).locator('[data-result-spy]')).toHaveText(NAMES[spy]!);
  await expect(tableOf(me).locator('.spy-chip.isspy')).toHaveCount(1);
  await expect(tableOf(me).locator('.spy-rtab li')).toHaveCount(3);
  for (const p of pages) await drawn(p);

  // round two: someone accuses the spy and the other agrees
  await tableOf(b).getByRole('button', { name: 'เริ่มรอบใหม่' }).click();
  const second = await whoIsSpy(pages);
  for (const p of pages) await drawn(p);
  const [acc, voter] = second.crew as [number, number];
  const spyName = NAMES[second.spy]!;
  await expect(tableOf(pages[acc]!).locator('.spy-chip', { hasText: 'แต้ม' }).first()).toBeVisible();
  await tableOf(pages[acc]!).getByRole('button', { name: 'กล่าวหา' }).click();
  await tableOf(pages[acc]!).locator('.spy-foot').getByRole('button', { name: spyName }).click();
  for (const p of pages) await expect(tableOf(p).locator('.spy-vote')).toBeVisible();
  await expect(tableOf(pages[voter]!).locator('.spy-vote')).toContainText(`${NAMES[acc]} กล่าวหา ${spyName}`);
  // the accused cannot vote and the round timer is paused
  await expect(tableOf(pages[second.spy]!).locator('.spy-vote')).toContainText('คุณถูกกล่าวหา');
  await expect(
    tableOf(pages[second.spy]!).locator('.spy-vote').getByRole('button', { name: 'เห็นด้วย', exact: true }),
  ).toHaveCount(0);
  await expect(tableOf(pages[voter]!).getByRole('timer')).toHaveAttribute('data-paused', '1');
  await pages[voter]!.waitForTimeout(300);
  await tableOf(pages[voter]!).locator('.spy-vote').getByRole('button', { name: 'เห็นด้วย', exact: true }).click();
  // a caught spy is not revealed yet: everyone sees who was caught, and the spy gets one last guess at the place
  for (const [i, p] of pages.entries())
    await expect(tableOf(p).locator('.spy-vote[data-kind="caught"]')).toContainText(
      i === second.spy ? 'คุณ คือสายลับ' : `${spyName} คือสายลับ`,
    );
  await expect(tableOf(pages[acc]!).getByRole('button', { name: 'กล่าวหา' })).toHaveCount(0);
  const place2 = (await tableOf(pages[acc]!).locator('[data-card-place]').textContent())!.trim();
  const caughtSpy = tableOf(pages[second.spy]!);
  await caughtSpy.locator('.spy-notes .spy-loc', { hasNotText: place2 }).first().click();
  await caughtSpy.getByRole('button', { name: 'ยืนยันเดา' }).click();
  for (const p of pages) await expect(tableOf(p).locator('.spy-result')).toHaveAttribute('data-outcome', 'guess_wrong');
  await expect(tableOf(pages[voter]!).locator('.spy-result .spy-verdict')).toContainText('คุณชนะรอบนี้');
  // points add up across rounds: the crew gets 1 in a round it wins, the spy nothing when caught or wrong (the spy is
  // drawn again each round, so the accuser may have been round one's spy)
  await expect(tableOf(pages[acc]!).locator('.spy-chip.me .spy-sc')).toHaveText(`${acc === spy ? 1 : 2} แต้ม`);

  // between rounds people may leave; the table notes it for the others
  await tableOf(c).getByRole('button', { name: 'ลุกจากวง' }).click();
  await expect(tableOf(a).locator('.spy-chip')).toHaveCount(2);
  await expect(tableOf(a).getByRole('button', { name: 'เริ่มรอบใหม่' })).toBeDisabled();
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});

test('one person with two bots: the bots vote when an accusation opens; the table fits a phone', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await person(ctx, errors);
  await p.goto('/');
  await onboard(p, 'ต้น');
  await p.getByLabel('ชื่อบ้าน').fill('บ้านสายลับบอท');
  await p.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await p.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(p.getByText('เชื่อมต่อแล้ว')).toBeAttached();
  await p.getByRole('button', { name: /เมนูบ้าน/ }).click();
  await houseTool(p, 'จัดวง');
  const manager = p.getByRole('dialog', { name: 'จัดวงในบ้าน' });
  await manager.getByRole('button', { name: 'เพิ่มวงหาสายลับ' }).click();
  const editor = p.getByRole('dialog', { name: 'เปิดวงหาสายลับใหม่' });
  await expect(editor.getByLabel('ชื่อวง')).toHaveValue('วงหาสายลับ');
  await editor.getByRole('button', { name: 'ทั้งหมด (40)' }).click();
  await editor.getByRole('button', { name: '5 นาที' }).click();
  await editor.getByRole('button', { name: 'เปิดวง' }).click();
  await expect(manager.locator('.tlist li', { hasText: 'วงหาสายลับ' })).toContainText('ทุกสถานที่ · 5 นาที');
  await p.keyboard.press('Escape');
  await gamesTab(p);
  await p.getByRole('button', { name: 'เข้าวงหาสายลับ' }).click();
  const t = tableOf(p);
  await t.getByRole('button', { name: 'นั่งเล่น' }).click();
  await expect(t.getByRole('button', { name: 'เริ่มเกม', exact: true })).toBeDisabled();
  await expect(t.locator('.spy-setup')).toContainText('ต้องมีอย่างน้อย 3 คน');
  await t.getByRole('button', { name: 'ใจถึง' }).click();
  await t.getByRole('button', { name: 'เซียน' }).click();
  await expect(t.locator('.spy-chip')).toHaveCount(3);
  await expect(t.getByRole('button', { name: 'เริ่มเกม', exact: true })).toBeEnabled();
  await t.getByRole('button', { name: 'เริ่มเกม', exact: true }).click();
  await expect(t.getByRole('timer')).toContainText('5:00');
  await expect(t.locator('.spy-notes .spy-loc')).toHaveCount(40);
  // no sideways scrolling on a phone
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  const spyMe = (await t.locator('[data-card-place]').textContent())?.includes('คุณคือสายลับ');
  await drawn(p);
  if (spyMe) {
    // the spy reveals themself: the round ends at once
    await t.getByRole('button', { name: 'เปิดเผยตัวและเดาสถานที่' }).click();
    await t.locator('.spy-notes .spy-loc').first().click();
    await t.getByRole('button', { name: 'ยืนยันเดา' }).click();
    await expect(t.locator('.spy-result')).toBeVisible();
  } else {
    // accuse a bot: the vote opens, the bots answer by themselves, and the round either ends or goes on
    await t.getByRole('button', { name: 'กล่าวหา' }).click();
    await t
      .locator('.spy-foot')
      .getByRole('button', { name: /^(พี่หมู|เฮียตี๋|น้าแดง|พี่โต|ป้าแจ่ม|ลุงเชิด|เจ๊ไหม|อาจารย์ปุ้ม)/ })
      .first()
      .click();
    await expect(t.locator('.spy-vote, .spy-result').first()).toBeVisible();
    await expect(t.locator('.spy-vote')).toHaveCount(0, { timeout: 15_000 });
    await expect(t.locator('.spy-result, .spy-notes').first()).toBeVisible();
  }
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});

test('table: the mic button toggles the real mic, muted people show on the chips, and the table chat stays at the table', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const pages = await threeInHouse(browser, errors);
  const [a, b, c] = pages;
  await a.setViewportSize({ width: 1280, height: 760 });

  await a.getByRole('button', { name: 'ตั้งวง', exact: true }).click();
  await a
    .getByRole('dialog', { name: 'เกม' })
    .getByRole('button', { name: /^เล่นหาสายลับ/ })
    .click();
  await expect(tableOf(a).getByRole('heading', { name: 'วงหาสายลับ' })).toBeVisible();
  await b.getByRole('button', { name: 'ตั้งวง', exact: true }).click();
  await b
    .getByRole('dialog', { name: 'เกม' })
    .getByRole('button', { name: /^เล่นหาสายลับ/ })
    .click();
  for (const p of [a, b]) await tableOf(p).getByRole('button', { name: 'นั่งเล่น' }).click();
  for (const p of [a, b]) await expect(tableOf(p).locator('.spy-chip')).toHaveCount(2);

  // the mic button follows and drives the real mic; my chip and the others' view of it show a muted mic
  const mic = tableOf(a).locator('.spy-mic');
  await expect(mic).toBeVisible();
  const meChipA = tableOf(a).locator('.spy-chip.me');
  const chipOfA = tableOf(b).locator('.spy-chip', { hasText: NAMES[0]! });
  if ((await mic.getAttribute('aria-pressed')) === 'true') await mic.click();
  await expect(mic).toHaveAttribute('aria-pressed', 'false');
  await expect(mic).toHaveAccessibleName('ไมค์ปิด');
  await expect(meChipA).toHaveClass(/muted/);
  await expect(chipOfA).toHaveClass(/muted/);
  await mic.click();
  await expect(mic).toHaveAttribute('aria-pressed', 'true');
  await expect(mic).toHaveAccessibleName('ไมค์เปิด');
  await expect(meChipA).not.toHaveClass(/muted/);
  await expect(chipOfA).not.toHaveClass(/muted/);
  // table chat: between the two at the table; the third person (in the house, not at the table) never gets it
  const chatA = tableOf(a).getByRole('complementary', { name: 'แชทในวง' });
  const chatB = tableOf(b).getByRole('complementary', { name: 'แชทในวง' });
  await expect(chatA).toBeVisible();
  await chatA.getByLabel('พิมพ์ข้อความ').fill('ที่นี่ต้องใช้บัตรไหม');
  await chatA.getByRole('button', { name: 'ส่ง', exact: true }).click();
  await expect(chatA.locator('.spy-msg.me')).toContainText('ที่นี่ต้องใช้บัตรไหม');
  await expect(chatB.locator('.spy-msg')).toContainText('ที่นี่ต้องใช้บัตรไหม');
  await expect(chatB.locator('.spy-msg small')).toHaveText(NAMES[0]!);
  await chatB.getByLabel('พิมพ์ข้อความ').fill('ไม่แน่ใจ คนเยอะมาก');
  await chatB.getByLabel('พิมพ์ข้อความ').press('Enter');
  await expect(chatA.locator('.spy-msg').nth(1)).toContainText('ไม่แน่ใจ คนเยอะมาก');
  // the house chat did not get the lines
  await expect(c.getByText('ที่นี่ต้องใช้บัตรไหม')).toHaveCount(0);
  // the game fills the space beside the chat: the column reaches (nearly) the chat column
  const gap = await a.evaluate(() => {
    const col = document.querySelector('.spy-view .spy-col')!.getBoundingClientRect();
    const chat = document.querySelector('.spy-view .spy-chat')!.getBoundingClientRect();
    return chat.left - col.right;
  });
  expect(gap).toBeLessThan(40);
  await a.waitForTimeout(400);

  // the person who joins later (watching or sitting) reads what was said
  await c.getByRole('button', { name: 'ตั้งวง', exact: true }).click();
  await c
    .getByRole('dialog', { name: 'เกม' })
    .getByRole('button', { name: /^เล่นหาสายลับ/ })
    .click();
  const chatC = tableOf(c).getByRole('complementary', { name: 'แชทในวง' });
  await expect(chatC.locator('.spy-msg')).toHaveCount(2);

  // a phone: the sheet is folded, shows the last line and a number; open, the accuse button stays reachable
  await b.setViewportSize({ width: 390, height: 780 });
  await b.waitForTimeout(300);
  await tableOf(c).getByRole('button', { name: 'นั่งเล่น' }).click();
  await tableOf(b).getByRole('button', { name: 'เริ่มเกม', exact: true }).click();
  await expect(tableOf(b).getByRole('timer')).toBeVisible();
  const chatBp = tableOf(b).getByRole('complementary', { name: 'แชทในวง' });
  if ((await chatBp.getAttribute('data-open')) === 'true') await chatBp.getByRole('button', { name: /^ย่อ/ }).click();
  await expect(chatBp).toHaveAttribute('data-open', 'false');
  await chatA.getByLabel('พิมพ์ข้อความ').fill('มีใครสงสัยใครบ้าง');
  await chatA.getByRole('button', { name: 'ส่ง', exact: true }).click();
  await expect(chatBp.locator('.spy-new')).toHaveText('1');
  await expect(chatBp.locator('.spy-last')).toContainText('มีใครสงสัยใครบ้าง');
  await drawn(b);
  await chatBp.getByRole('button', { name: /^เปิด/ }).click();
  await expect(chatBp).toHaveAttribute('data-open', 'true');
  await expect(chatBp.locator('.spy-new')).toHaveCount(0);
  const accuse = tableOf(b).getByRole('button', { name: 'กล่าวหา' });
  await accuse.scrollIntoViewIfNeeded();
  const [ab, cb] = await Promise.all([accuse.boundingBox(), chatBp.boundingBox()]);
  expect(ab!.y + ab!.height).toBeLessThanOrEqual(cb!.y + 1);
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});
