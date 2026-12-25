import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('pictures are pasted or dropped into the report form, up to three, and text paste still works', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านวางรูป');
  await a.getByRole('button', { name: 'อื่น ๆ', exact: true }).click();
  await a.getByRole('button', { name: /^แจ้งปัญหาหรือขอปรับปรุง/ }).click();
  const form = a.getByRole('dialog', { name: 'แจ้งปัญหาหรือเสนอไอเดีย' });
  const area = form.getByTestId('support-drop');
  const thumbs = form.locator('.support-shots li');
  await expect(area).toContainText('V');
  await expect(form.getByRole('button', { name: 'เลือกรูปจากเครื่อง' })).toBeVisible();

  // a text paste is not taken over
  const details = form.getByLabel('รายละเอียด');
  await details.focus();
  const textPrevented = await details.evaluate((el) => {
    const dt = new DataTransfer();
    dt.setData('text/plain', 'hello');
    const e = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
    el.dispatchEvent(e);
    return e.defaultPrevented;
  });
  expect(textPrevented).toBe(false);
  await expect(thumbs).toHaveCount(0);

  // a picture is made in the page, then pasted (as the clipboard files) from inside the details box
  const paste = (count: number) =>
    details.evaluate(async (el, n) => {
      const dt = new DataTransfer();
      for (let i = 0; i < n; i++) {
        const cv = document.createElement('canvas');
        cv.width = 300;
        cv.height = 200;
        const g = cv.getContext('2d') as CanvasRenderingContext2D;
        g.fillStyle = `hsl(${i * 70 + Math.random() * 30},70%,50%)`;
        g.fillRect(0, 0, 300, 200);
        const blob = await new Promise<Blob>((ok) => cv.toBlob((b) => ok(b as Blob), 'image/png'));
        dt.items.add(new File([blob], `clip${i}.png`, { type: 'image/png' }));
      }
      const e = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
      el.dispatchEvent(e);
      return e.defaultPrevented;
    }, count);
  expect(await paste(1)).toBe(true);
  await expect(thumbs).toHaveCount(1);

  // a drop onto the area lights it up while dragging, then attaches
  await area.evaluate((el) => {
    const dt = new DataTransfer();
    dt.items.add(new File(['x'], 'x.txt', { type: 'text/plain' }));
    el.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
  await expect(area).toHaveClass(/\bon\b/);
  await area.evaluate(async (el) => {
    const cv = document.createElement('canvas');
    cv.width = 200;
    cv.height = 200;
    (cv.getContext('2d') as CanvasRenderingContext2D).fillRect(0, 0, 200, 200);
    const blob = await new Promise<Blob>((ok) => cv.toBlob((b) => ok(b as Blob), 'image/png'));
    const dt = new DataTransfer();
    dt.items.add(new File([blob], 'drop.png', { type: 'image/png' }));
    el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
  await expect(thumbs).toHaveCount(2);
  await expect(area).not.toHaveClass(/\bon\b/);

  // three more are offered but only one fits
  await paste(3);
  await expect(thumbs).toHaveCount(3);
  await expect(area).toContainText('แนบครบ 3 รูปแล้ว');
  await expect(form.getByRole('button', { name: 'เลือกรูปจากเครื่อง' })).toBeHidden();

  // removing one brings the button back
  await form.getByRole('button', { name: 'เอารูปที่ 1 ออก' }).click();
  await expect(thumbs).toHaveCount(2);
  await expect(form.getByRole('button', { name: 'เลือกรูปจากเครื่อง' })).toBeVisible();
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});
