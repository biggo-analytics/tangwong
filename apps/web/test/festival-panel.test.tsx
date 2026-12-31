import { signal } from '@preact/signals';
import type { HouseInfo } from '@tangwong/protocol';
import type { FestivalState } from '@tangwong/protocol/festival';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { HouseSession } from '../src/lib/house';
import { FestivalPanel } from '../src/ui/FestivalPanel';
import { festivalDisplay } from '../src/ui/festival-state';

vi.mock('../src/ui/festival-art', async () => ({
  ...(await import('../src/ui/festival-content')),
  FestivalIcon: () => null,
  FestivalScene: ({ still }: { still: boolean }) => <div data-motion={still ? 'still' : 'full'} />,
}));

const host = document.createElement('div');
const request = vi.fn<typeof fetch>();
const info = { id: 'a/b', name: 'บ้าน', owner: 'owner', created: Date.UTC(2025, 3, 4) };
const state = signal<HouseInfo>(info);
const status = signal('open');
const appointed = signal(false);
const DECEMBER = Date.UTC(2026, 11, 19);
let today = DECEMBER;
const house = {
  id: info.id,
  house: state,
  status,
  role: signal('member'),
  isCoOwner: () => appointed.value,
  serverNow: () => today,
};
const close = vi.fn();

beforeEach(() => {
  document.body.append(host);
  status.value = 'open';
  house.role.value = 'member';
  appointed.value = false;
  today = DECEMBER;
  vi.stubGlobal(
    'fetch',
    request.mockReset().mockImplementation(async () => Response.json({ ok: true })),
  );
});
afterEach(() => {
  act(() => render(null, host));
  host.remove();
  festivalDisplay.value = 'full';
  vi.unstubAllGlobals();
});

function mount(festival?: FestivalState, quiet = false) {
  act(() => {
    state.value = { ...info, festival };
    render(<FestivalPanel house={house as unknown as HouseSession} close={close} quiet={quiet} />, host);
  });
}
function button(label: string) {
  const item = [...host.querySelectorAll('button')].find(
    (b) => (b.getAttribute('aria-label') ?? b.textContent?.replace('✓ ', '')) === label,
  );
  if (!item) throw new Error(`Missing button ${label}`);
  return item;
}
async function click(label: string) {
  await act(() => button(label).click());
  await act(() => new Promise<void>((done) => setTimeout(done, 0)));
}

it('keeps the calendar interactive for members without publishing trials or creating souvenirs', async () => {
  mount();
  expect(host.querySelectorAll('button[aria-label^="ดูตัวอย่าง"]')).toHaveLength(16);
  expect(host.textContent).not.toContain('ใช้ธีมนี้ทั้งบ้าน');
  // First Saturday in September, and a range across New Year's Eve, both in Bangkok.
  expect(button('ดูตัวอย่างคืนเล่นเกม').textContent).toContain('5 ก.ย.');
  expect(button('ดูตัวอย่างปีใหม่').textContent).toContain('29 ธ.ค. – 2 ม.ค.');
  await click('ดูตัวอย่างสงกรานต์');
  await click('ก่อนงาน');
  expect(host.textContent).toContain('มีของมาส่งที่บ้าน');
  await click('วันงาน');
  for (const item of ['มะลิ', 'กุหลาบ', 'ดาวเรือง']) await click(item);
  expect(host.textContent).toContain('ตัวอย่างของที่ระลึก');
  await click('สมุดบ้าน');
  expect(host.querySelectorAll('li')).toHaveLength(0);
  expect(request).not.toHaveBeenCalled();
});

it('updates the calendar controls when the owner appoints and removes a co-owner', async () => {
  mount();
  act(() => {
    appointed.value = true;
  });
  await click('เปิดตามปฏิทิน');
  expect(request).toHaveBeenCalledWith(
    '/api/houses/a%2Fb/festival',
    expect.objectContaining({ method: 'PATCH', body: '{"mode":"auto"}' }),
  );
  await click('ปฏิทิน');
  act(() => {
    appointed.value = false;
  });
  expect(host.textContent).not.toContain('ใช้ธีมนี้ทั้งบ้าน');
  expect(host.textContent).not.toContain('ปิดเทศกาลทั้งบ้าน');
});

it('saves the owner’s selection only on an explicit house action and can resume automatic dates or switch off', async () => {
  house.role.value = 'owner';
  mount();
  await click('ดูตัวอย่างสงกรานต์');
  expect(request).not.toHaveBeenCalled();
  for (const [label, mode] of [
    ['ใช้ธีมนี้ทั้งบ้าน', 'songkran'],
    ['เปิดตามปฏิทิน', 'auto'],
    ['ปิดเทศกาลทั้งบ้าน', 'off'],
  ] as const) {
    await click(label);
    expect(request).toHaveBeenLastCalledWith(
      '/api/houses/a%2Fb/festival',
      expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ mode }) }),
    );
    act(() => {
      state.value = { ...info, festival: { mode } };
    });
    expect(button('ห้องวันนี้').getAttribute('aria-pressed')).toBe('true');
    await click('ปฏิทิน');
  }
  expect(request).toHaveBeenCalledTimes(3);
});

it('ends the New Year countdown for a house that never chose a festival', async () => {
  today = Date.UTC(2026, 11, 31, 12);
  house.role.value = 'owner';
  mount();
  const row = () => host.querySelector('.fp-row [aria-label="นับถอยหลังปีใหม่บนแผนที่"]');
  expect(row()).toBeTruthy();
  await click('ปฏิทิน');
  expect(host.querySelector('.fp-owner')?.textContent).toContain('นับถอยหลังปีใหม่จะหายไปทั้งบ้านด้วย');
  await click('ปิดเทศกาลทั้งบ้าน');
  expect(request).toHaveBeenLastCalledWith(
    '/api/houses/a%2Fb/festival',
    expect.objectContaining({ method: 'PATCH', body: '{"mode":"off"}' }),
  );
  mount({ mode: 'off' });
  await click('ปฏิทิน');
  expect(button('ปิดเทศกาลทั้งบ้าน').disabled).toBe(true);
  expect(row()).toBeNull();
  expect(host.textContent).toContain('ปิดไว้ทั้งบ้าน');
  // on any other day there is no countdown to speak of
  today = DECEMBER;
  mount({ mode: 'off' });
  expect(host.textContent).not.toContain('ปิดไว้ทั้งบ้าน');
  expect(host.textContent).not.toContain('นับถอยหลังปีใหม่');
});

it('submits one missing item and reveals the souvenir only from shared house progress', async () => {
  mount({ mode: 'auto', progress: { '2026-xmas': 3 } });
  await click('ดาวทอง');
  expect(request).not.toHaveBeenCalled();
  const red = button('โบแดง');
  await act(() => {
    red.click();
    red.click();
  });
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith(
    '/api/houses/a%2Fb/festival',
    expect.objectContaining({ method: 'POST', body: JSON.stringify({ key: '2026-xmas', item: 2 }) }),
  );
  expect(host.textContent).not.toContain('เก็บในสมุดบ้านแล้ว');
  act(() => {
    state.value = { ...info, festival: { mode: 'auto', progress: { '2026-xmas': 7, '2026-cat': 2 } } };
  });
  expect(host.textContent).toContain('เก็บในสมุดบ้านแล้ว');
  await click('สมุดบ้าน');
  expect(host.querySelectorAll('li')).toHaveLength(1);
  expect(host.textContent).toContain('ดาวประจำบ้าน');
});

it('freezes the scene in a meeting, respects local display choices and disables disconnected writes', async () => {
  mount({ mode: 'xmas' }, true);
  expect(host.querySelector('[data-motion="still"]')).toBeTruthy();
  expect(host.textContent).toContain('ประชุม โฟกัส หรือคอลทั้งบ้าน');
  expect(button('ถุงเท้า').disabled).toBe(true);
  await click('ซ่อน');
  expect(host.querySelector('[data-motion]')).toBeNull();
  await click('ภาพนิ่ง');
  mount({ mode: 'xmas' });
  expect(host.querySelector('[data-motion="still"]')).toBeTruthy();
  await click('ภาพเคลื่อนไหว');
  expect(host.querySelector('[data-motion="full"]')).toBeTruthy();
  act(() => {
    status.value = 'retrying';
  });
  expect(button('ถุงเท้า').disabled).toBe(true);
  expect(request).not.toHaveBeenCalled();
});
it('reports a stale event without marking the item as used', async () => {
  mount({ mode: 'xmas' });
  request.mockResolvedValueOnce(Response.json({ error: 'festival_inactive' }, { status: 409 }));
  await click('ดาวทอง');
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('เทศกาลเปลี่ยนแล้ว');
  expect(button('ดาวทอง').getAttribute('aria-pressed')).toBe('false');
});
