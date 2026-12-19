import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { language } from '../src/lib/i18n';
import { navigate, route } from '../src/lib/store';
import { Pricing } from '../src/ui/Pricing';

const host = document.createElement('div');
const request = vi.fn<typeof fetch>();
const input = (name: string) => host.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
const button = (name: string) =>
  [...host.querySelectorAll('button')].find((node) => node.textContent?.trim() === name)!;
const result = () => host.querySelector('.price-result')!;
const choice = () => result().querySelector('h3')?.textContent;
const bill = () => result().querySelector('.price-number')?.textContent;
const custom = () => host.querySelector('textarea')!;
const select = (name: string) => act(() => input(name).click());
function enter(name: string, value: string) {
  act(() => {
    const field = input(name);
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
beforeEach(() => {
  document.body.append(host);
  language.value = 'th';
  vi.stubGlobal('fetch', request.mockReset());
});
afterEach(() => {
  act(() => render(null, host));
  host.remove();
  language.value = 'th';
  navigate('/');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('opens the public route with either path, restores the title and ignores unrelated URLs', () => {
  const title = document.title;
  for (const path of ['/pricing', '/pricing/', '/pricing#enterprise']) {
    navigate(path);
    expect(route.value.name).toBe('pricing');
  }
  navigate('/pricing/other');
  expect(route.value.name).toBe('home');
  act(() => render(<Pricing />, host));
  expect(document.title).toContain('แพ็กเกจและราคา');
  expect([...host.querySelectorAll('.price-members')].map((node) => node.textContent)).toEqual(
    [8, 25, 50, 100].map((n) => `สมาชิกสูงสุด ${n} คน`),
  );
  expect(host.textContent).not.toContain('ออนไลน์พร้อมกัน');
  act(() => render(null, host));
  expect(document.title).toBe(title);
});

it('adds seats once, highlights the cheaper bundle and updates both billing switches together', () => {
  act(() => render(<Pricing />, host));
  act(() => button('8 คน').click());
  expect(choice()).toBe('Free');
  select('daily');
  expect(choice()).toBe('Lite');
  enter('members', '26');
  expect(choice()).toBe('Lite + People');
  expect(bill()).toContain('348 บาท');
  act(() => button('หลายเครื่องมือ').click());
  expect(choice()).toBe('Team');
  expect(bill()).toContain('790 บาท');
  select('promo');
  expect(choice()).toBe('Lite + People + Work + Connect + Voice');
  expect(bill()).toContain('745 บาท');
  expect(result().textContent).toContain('795 บาท');
  expect(result().textContent).toContain('หลังหมดโปร Team');
  expect(result().textContent).toContain('9,390 บาท');
  act(() => button('รายปี').click());
  expect(input('promo').disabled).toBe(true);
  expect(input('promo').checked).toBe(false);
  expect(choice()).toBe('Team');
  expect(bill()).toContain('7,900 บาท');
  expect(result().textContent).toContain('658.33 บาท');
  expect([...host.querySelectorAll('.price-cycle [aria-pressed="true"]')].map((node) => node.textContent)).toEqual([
    'รายปี',
    'รายปี',
  ]);
  expect(host.querySelector('.price-extras strong')?.textContent).toContain('1,188 บาท');
  act(() => button('รายเดือน').click());
  act(() => button('25 คน').click());
  select('automation');
  expect(choice()).toBe('Lite + Connect + Insights');
  expect(input('connect').disabled).toBe(true);
  expect(input('insights').checked).toBe(true);
  act(() => {
    language.value = 'en';
  });
  expect(bill()).toContain('฿697');
  expect(input('automation').checked).toBe(true);
  expect(document.title).toContain('Plans and pricing');
  expect(request).not.toHaveBeenCalled();
});

it('rejects invalid values without quoting a plan and handles requests beyond the standard capacity', () => {
  act(() => render(<Pricing />, host));
  for (const value of ['', '0', '-1', '1.5', '9007199254740992']) {
    enter('members', value);
    expect(result().textContent).toContain('กรอกจำนวนเต็ม');
    expect(bill()).toBeUndefined();
    expect(custom()).toBeNull();
  }
  enter('members', '100');
  expect(choice()).toBe('Business');
  enter('minutes', '1201');
  expect(choice()).toBe('ขอประเมินการใช้งานเพิ่มเติม');
  expect(bill()).toBeUndefined();
  enter('minutes', '0');
  enter('rooms', '11');
  expect(custom().value).toContain('11 ห้องโครงการ');
  enter('rooms', '');
  expect(custom()).toBeNull();
  expect(request).not.toHaveBeenCalled();
});

it('creates a local-only enterprise brief, clears stale copy status and handles a denied clipboard', async () => {
  navigate('/pricing#enterprise');
  const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
  await act(() => render(<Pricing />, host));
  expect(input('members').value).toBe('101');
  expect(input('promo').disabled).toBe(true);
  expect(bill()).toBeUndefined();
  select('automation');
  expect(custom().value).toContain('เชื่อมเครื่องมือ');
  expect(custom().value).toContain('วิเคราะห์ภาพรวม');
  expect(write).not.toHaveBeenCalled();
  await act(async () => button('คัดลอกข้อความ').click());
  expect(write).toHaveBeenCalledWith(custom().value);
  expect(result().querySelector('[role=status]')?.textContent).toBe('คัดลอกแล้ว');
  enter('members', '502');
  expect(result().querySelector('[role=status]')?.textContent).toBe('');
  expect(custom().value).toContain('502 คน');
  write.mockRejectedValueOnce(new Error());
  await act(async () => button('คัดลอกข้อความ').click());
  expect(result().textContent).toContain('เลือกข้อความไว้แล้ว');
  expect(custom().selectionEnd).toBe(custom().value.length);
  act(() => button('8 คน').click());
  act(() => button('เตรียมคำขอใบเสนอราคา').click());
  expect(input('members').value).toBe('101');
  expect(document.activeElement).toBe(input('members'));
  expect(request).not.toHaveBeenCalled();
});
