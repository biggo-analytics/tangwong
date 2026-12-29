import { expect, type Locator, test } from '@playwright/test';
import { onboard, onboardAtHome } from './helpers';

test.use({ serviceWorkers: 'block' });

async function usesPicker(control: Locator) {
  const appearance = await control.evaluate((select) => getComputedStyle(select).appearance);
  const supported = await control.evaluate(
    () =>
      CSS.supports('appearance: base-select') &&
      CSS.supports('selector(select::picker(select))') &&
      !matchMedia('(forced-colors: active)').matches,
  );
  if (supported) expect(appearance).toBe('base-select');
  return supported;
}

test('display icons leave the native language, theme and view labels readable', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 622 });
  await page.goto('/');
  const choices = page.locator('main.welcome .display-choice');
  await expect(choices).toHaveCount(3);
  for (const width of [1024, 390]) {
    await page.setViewportSize({ width, height: 622 });
    for (const choice of await choices.all()) {
      const select = choice.locator('select');
      const icon = choice.locator('svg');
      await expect(select).toBeVisible();
      if (width <= 480 || !(await usesPicker(select))) {
        await expect(icon).toBeHidden();
      } else {
        await expect(icon).toBeVisible();
        expect(
          await select.evaluate((el) => {
            const label = el.getBoundingClientRect().left + Number.parseFloat(getComputedStyle(el).paddingInlineStart);
            return label - el.parentElement!.querySelector('svg')!.getBoundingClientRect().right;
          }),
        ).toBeGreaterThanOrEqual(4);
      }
    }
    await choices
      .first()
      .locator('select')
      .selectOption(width > 480 ? 'en' : 'th');
    await expect(choices.last().locator('select')).toHaveAccessibleName(width > 480 ? 'House view' : 'มุมมองบ้าน');
  }
});

test('keyboard choices stay in the open menu and Escape closes only that layer', async ({ page }) => {
  await page.goto('/');
  await onboardAtHome(page, 'ผู้ทดสอบ');
  await page.getByRole('button', { name: 'แจ้งปัญหาหรือเสนอไอเดีย' }).click();
  const dialog = page.getByRole('dialog');
  const category = dialog.getByRole('combobox', { name: 'หมวดหมู่' });
  await expect(category).toHaveValue('bug');
  if (await usesPicker(category)) {
    await category.press('Space');
    await expect(page.locator('select:open')).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeVisible();
    await expect(category).toHaveValue('bug');
    await expect(category).toBeFocused();
    await category.press('Space');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
  } else await category.selectOption('feature');
  await expect(category).toHaveValue('feature');
  if (await usesPicker(category)) {
    await category.click();
    await category.locator('option[value="bug"]').click();
    await expect(category).toHaveValue('bug');
    await expect(dialog).toBeVisible();
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('all three display selectors fit a small phone and the open list follows the theme', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');
  await onboard(page, 'ผู้ทดสอบ');
  await page.getByRole('button', { name: 'ตั้งค่า', exact: true }).click();
  const list = page.locator('.display-options select');
  await expect(list).toHaveCount(3);
  await page.getByRole('combobox', { name: /Language/ }).selectOption('en');
  for (const mode of ['night', 'day']) {
    await page.getByRole('combobox', { name: 'Theme' }).selectOption(mode);
    await expect(page.locator('html')).toHaveAttribute('data-mode', mode);
    for (const select of await list.all()) {
      await expect(select).toBeInViewport({ ratio: 1 });
      expect((await select.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      if (!(await usesPicker(select))) continue;
      await select.click();
      const current = select.locator('option:checked');
      await expect(current).toBeInViewport({ ratio: 1 });
      await expect(current).toHaveCSS('font-weight', '700');
      const colors = await select.evaluate((el) => {
        // Resolve the inherited tokens to the same color notation as the computed styles.
        const sample = document.createElement('span');
        sample.style.cssText = 'position:absolute;background:var(--card);color:var(--accent-soft)';
        el.parentElement?.append(sample);
        const card = getComputedStyle(sample).backgroundColor;
        const checked = getComputedStyle(sample).color;
        sample.remove();
        return { card, checked, menu: getComputedStyle(el, '::picker(select)').backgroundColor };
      });
      expect(colors.menu).toBe(colors.card);
      await expect(current).toHaveCSS('background-color', colors.checked);
      await page.keyboard.press('Escape');
      await expect(page.locator('select:open')).toHaveCount(0);
    }
  }
});

test('choosing audio devices cannot trigger a house shortcut or close the voice panel', async ({ page }) => {
  await page.goto('/');
  await onboard(page, 'ผู้ทดสอบ');
  await page.getByLabel('ชื่อบ้าน').fill('บ้านทดสอบเสียง');
  await page.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await page.getByRole('button', { name: 'สร้างบ้าน', exact: true }).click();
  await expect(page.getByText('เชื่อมต่อแล้ว', { exact: true })).toBeVisible();
  const mic = page.getByRole('button', { name: 'ไมค์', exact: true });
  await expect(mic).toHaveAttribute('aria-pressed', 'false');
  await page.locator('.dk-caret[aria-label="ตั้งค่าเสียง"]').click();
  const panel = page.getByRole('dialog', { name: 'ตั้งค่าเสียงและกล้อง' });
  await panel.getByRole('checkbox', { name: 'กด Space ค้างเพื่อพูด' }).check();
  const device = panel.getByRole('combobox', { name: 'ไมโครโฟน' });
  await expect(device).toHaveValue('');
  if (await usesPicker(device)) {
    // House and push-to-talk shortcuts listen on window. Observe bubbling without requesting microphone access.
    await page.evaluate(() => {
      window.addEventListener('keydown', (event) => {
        if (event.target instanceof HTMLOptionElement) document.body.dataset.shortcut = event.code;
      });
    });
    await device.press('Space');
    await expect(page.locator('select:open')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(device).toBeFocused();
    await device.press('Space');
    await page.keyboard.down('Space');
    await expect(mic).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.up('Space');
    if (await page.locator('select:open').count()) await page.keyboard.press('Escape');
    await device.press('Space');
    await page.keyboard.press('Enter');
    await expect(panel).toBeVisible();
    await expect(page.locator('.chat')).toBeHidden();
    expect(await page.locator('body').getAttribute('data-shortcut')).toBeNull();
  }
  await expect(mic).toHaveAttribute('aria-pressed', 'false');
});
