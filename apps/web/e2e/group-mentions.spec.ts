import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

const post = (p: Page, path: string, body: object) =>
  p.evaluate(
    async ([url, data]) => {
      const r = await fetch(url as string, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      return (await r.json()) as { role?: { id: string } };
    },
    [path, body] as const,
  );

test('@กลุ่ม offers online and mentionable roles, tells the role’s members, and follows a rename', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านกลุ่ม');
  const house = new URL(a.url()).pathname.split('/')[2]!;
  const bUid = await b.evaluate(
    async () => ((await (await fetch('/api/me')).json()) as { me: { uid: string } }).me.uid,
  );
  const made = await post(a, `/api/houses/${house}/roles`, {
    name: 'ทีมครัว',
    color: '#2f9e6b',
    perms: [],
    mentionable: true,
  });
  const role = made.role!.id;
  await post(a, `/api/houses/${house}/members/${bUid}/roles`, { role, on: true });

  await a.getByRole('button', { name: /^แชท/ }).click();
  const box = a.locator('.chat').getByLabel('ข้อความ');
  await box.click();
  await box.pressSequentially('ช่วยด้วย @');
  const pick = a.getByRole('listbox', { name: 'เลือกคนที่จะกล่าวถึง' });
  await expect(pick.getByText('กลุ่ม', { exact: true })).toBeVisible();
  await expect(pick.getByRole('option', { name: /ออนไลน์/ })).toBeVisible();
  await expect(pick.getByRole('option', { name: /ทีมครัว/ })).toContainText('1 คน');
  await box.pressSequentially('ครัว');
  await box.press('Enter');
  await expect(box).toHaveValue('ช่วยด้วย @ทีมครัว ');
  await box.pressSequentially('ด่วน');
  await box.press('Enter');
  // B had the chat closed: the toast names the group, and the message shows the role
  await expect(b.locator('#toasts')).toContainText('กล่าวถึงกลุ่มของคุณ');
  await b.getByRole('button', { name: /^แชท/ }).click();
  const line = b.locator('.chat ol > li', { hasText: 'ด่วน' });
  await expect(line.locator('.mention')).toHaveText('@ทีมครัว');
  await expect(line.locator('.mention')).toHaveClass(/me/);

  // a rename shows on the old message at once
  await post(a, `/api/houses/${house}/roles/${role}`, {
    name: 'ทีมสวน',
    color: '#2f9e6b',
    perms: [],
    mentionable: true,
  });
  await expect(line.locator('.mention')).toHaveText('@ทีมสวน');
  expect(errors).toEqual([]);
});
