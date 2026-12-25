import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('a suggestion with pictures can be sent from inside the house', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านขอปรับปรุง');
  await a.getByRole('button', { name: 'อื่น ๆ', exact: true }).click();
  await a.getByRole('button', { name: /^แจ้งปัญหาหรือขอปรับปรุง/ }).click();
  const form = a.getByRole('dialog', { name: 'แจ้งปัญหาหรือเสนอไอเดีย' });
  await form.getByLabel('หมวดหมู่').selectOption('idea');
  await form.getByLabel('รายละเอียด').fill('อยากได้ปุ่มปรับเสียงเพิ่ม');

  // pictures drawn in the page itself, so no image file is needed; a fourth one is not taken
  const png = async (color: string) =>
    a.evaluate(async (c) => {
      const cv = document.createElement('canvas');
      cv.width = 2400;
      cv.height = 1800;
      const g = cv.getContext('2d')!;
      g.fillStyle = c;
      g.fillRect(0, 0, 2400, 1800);
      const blob = await new Promise<Blob>((ok) => cv.toBlob((b) => ok(b!), 'image/png'));
      return Array.from(new Uint8Array(await blob.arrayBuffer()));
    }, color);
  const files = [] as { name: string; mimeType: string; buffer: Buffer }[];
  for (const [i, c] of ['#c33', '#3c3', '#33c', '#cc3'].entries())
    files.push({ name: `shot${i}.png`, mimeType: 'image/png', buffer: Buffer.from(await png(c)) });
  await form.locator('input[type=file]').setInputFiles(files);
  await expect(form.locator('.support-shots li')).toHaveCount(3);
  await expect(form.getByRole('button', { name: 'เลือกรูปจากเครื่อง' })).toBeHidden();
  await expect(form.getByTestId('support-drop')).toContainText('แนบครบ 3 รูปแล้ว');

  // the server takes only a JPEG (it checks the first bytes), so a 201 for each picture says it was shrunk to one
  const sent: { type: string | undefined; status: number }[] = [];
  a.on('response', (res) => {
    const r = res.request();
    if (r.method() === 'PUT' && r.url().includes('/images'))
      sent.push({
        type: r.headers()['content-type'],
        status: res.status(),
      });
  });
  await form.getByRole('button', { name: 'ส่งรายงาน' }).click();
  await expect(form.getByRole('status')).toContainText('รับเรื่องแล้ว');
  await expect(form.getByRole('status')).not.toContainText('ไม่สำเร็จ');
  expect(sent).toHaveLength(3);
  for (const s of sent) {
    expect(s.type).toBe('image/jpeg');
    expect(s.status).toBe(201);
  }
  expect(errors).toEqual([]);
});
