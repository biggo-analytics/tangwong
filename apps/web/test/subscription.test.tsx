import { quote, type SubscriptionView } from '@tangwong/protocol/plans';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { language } from '../src/lib/i18n';
import { Subscription } from '../src/ui/Subscription';

const host = document.createElement('div');
const request = vi.fn<typeof fetch>();
const close = vi.fn();
const day = 86_400_000;
const free = quote({ plan: 'free', addons: [], cycle: 'month' })!;
const lite = quote({ plan: 'lite', addons: [], cycle: 'month' })!;
const team = quote({ plan: 'team', addons: [], cycle: 'month' })!;
const usage = { members: 7, rooms: 1, bytes: 60_000_000, seconds: 0 };
const base: SubscriptionView = {
  managed: true,
  trial: false,
  trialAvailable: true,
  revision: 5,
  usage,
  current: free,
  history: [],
};

beforeEach(() => {
  document.body.append(host);
  language.value = 'th';
  vi.stubGlobal(
    'fetch',
    request.mockReset().mockImplementation(async () => Response.json(base)),
  );
});
afterEach(() => {
  act(() => render(null, host));
  host.remove();
  language.value = 'th';
  vi.unstubAllGlobals();
});

function respond(changes: Partial<SubscriptionView>) {
  request.mockResolvedValueOnce(Response.json({ ...base, ...changes }));
}
async function mount(house = 'my-house') {
  await act(() => render(<Subscription house={house} close={close} />, host));
  await act(() => new Promise<void>((done) => setTimeout(done, 0)));
}
function button(text: string) {
  const match = [...host.querySelectorAll('button')].find((button) => button.textContent?.startsWith(text));
  if (!match) throw new Error(`Missing button ${text}`);
  return match;
}
async function click(text: string) {
  await act(() => button(text).click());
  await act(() => new Promise<void>((done) => setTimeout(done, 0)));
}
function toggle(name: string) {
  const input = [...host.querySelectorAll('label')]
    .find((el) => el.textContent?.startsWith(name))
    ?.querySelector('input');
  if (!input) throw new Error(`Missing option ${name}`);
  act(() => input.click());
}
const page = () => host.textContent!;
const lastRequest = () => JSON.parse(request.mock.calls.at(-1)![1]!.body as string);

it('gets the private usage view, warns near a limit and never sends a trial without confirmation', async () => {
  await mount('a/b');
  expect(request).toHaveBeenCalledWith(
    '/api/houses/a%2Fb/subscription',
    expect.objectContaining({
      method: 'GET',
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'error',
    }),
  );
  expect(page()).toContain('7 / 8');
  expect(page()).toContain('ใกล้เต็ม');
  expect(page()).toContain('เต็มแล้ว');
  expect(page()).toContain('60 / 100');
  await click('เริ่มทดลอง Lite');
  expect(request).toHaveBeenCalledTimes(1);
  respond({ trial: true, trialAvailable: false, current: lite, until: Date.now() + 14 * day });
  await click('ยืนยันเริ่มทดลอง');
  expect(lastRequest()).toEqual({ action: 'trial', revision: 5 });
  expect(page()).toContain('กำลังทดลองฟรี');
  expect(page()).toContain('ไม่มีการตัดเงินอัตโนมัติ');
  expect(page()).not.toContain('เริ่มทดลอง Lite');
});

it('accepts one request only, with the selected option ids and revision, then cancels only the pending order', async () => {
  const offer = { plan: 'lite', addons: ['people', 'voice'], cycle: 'year' } as const;
  await mount();
  await click('เลือกแพ็กเกจ');
  toggle('People');
  await click('ส่งคำขอ');
  toggle('Voice');
  expect(page()).not.toContain('ยืนยันส่งคำขอ');
  await click('รายปี');
  expect(page()).toContain('5,715 บาท/ปี');
  expect(page()).toContain('50 คน · 1 ห้องโครงการ · 500 MB · ถอดเสียง 300 นาที/เดือน');
  await click('ส่งคำขอ');
  expect(request).toHaveBeenCalledTimes(1);
  respond({
    trialAvailable: false,
    revision: 6,
    pending: { id: 'opaque', at: Date.now(), offer: quote({ ...offer, addons: [...offer.addons] })! },
  });
  const submit = button('ยืนยันส่งคำขอ');
  await act(() => {
    submit.click();
    submit.click();
  });
  await act(() => new Promise<void>((done) => setTimeout(done, 0)));
  expect(lastRequest()).toEqual({ action: 'request', offer, revision: 5 });
  expect(request).toHaveBeenCalledTimes(2);
  expect(page()).toContain('รอผู้ดูแลระบบอนุมัติ');
  expect(page()).not.toContain('เลือกแพ็กเกจ');
  expect(page()).not.toContain('opaque');
  await click('ยกเลิกคำขอ');
  expect(request).toHaveBeenCalledTimes(2);
  await click('ยืนยันยกเลิกคำขอ');
  expect(lastRequest()).toEqual({ action: 'cancel', revision: 6 });
  expect(page()).toContain('เลือกแพ็กเกจ');
});

it('shows introductory monthly Lite pricing only when eligible and clears ineligible add-ons on a plan switch', async () => {
  respond({ introLeft: 3 });
  await mount();
  await click('เลือกแพ็กเกจ');
  toggle('People');
  expect(page()).toContain('298 บาท/เดือน');
  expect(page()).toContain('จากนั้น 348 บาท/เดือน');
  await click('รายปี');
  expect(page()).not.toContain('ราคาโปร');
  await click('Team');
  expect(host.querySelectorAll('input[type=checkbox]')).toHaveLength(1);
  toggle('Insights');
  expect(page()).toContain('11,488 บาท/ปี');
  await click('Business');
  expect(host.querySelectorAll('input[type=checkbox]')).toHaveLength(0);
  expect(page()).toContain('16,900 บาท/ปี');
  await click('ส่งคำขอ');
  await click('ยืนยันส่งคำขอ');
  expect(lastRequest()).toEqual({
    action: 'request',
    revision: 5,
    offer: { plan: 'business', addons: [], cycle: 'year' },
  });
});

it('blocks insufficient capacity for counts and bytes, but excludes transcription which resets monthly', async () => {
  respond({ usage: { members: 26, rooms: 2, bytes: 500_000_001, seconds: 23_000 } });
  await mount();
  expect(button('เริ่มทดลอง Lite').disabled).toBe(true);
  await click('เลือกแพ็กเกจ');
  expect(button('ส่งคำขอ').disabled).toBe(true);
  toggle('People');
  toggle('Work');
  expect(button('ส่งคำขอ').disabled).toBe(true);
  expect(page()).toContain('พื้นที่ไฟล์');
  await click('Team');
  expect(button('ส่งคำขอ').disabled).toBe(false);
  await click('กลับไปดูแพ็กเกจ');
  expect(request).toHaveBeenCalledTimes(1);
});

it('reminds about expiry in English and shows approved future terms without offering another renewal', async () => {
  const from = Date.now() + 3 * day;
  const until = from + 31 * day;
  const active = { current: team, trialAvailable: false, until: from };
  language.value = 'en';
  respond(active);
  await mount();
  expect(page()).toContain('3 days or less remaining');
  expect(page()).toContain('Renew or change plan');
  respond({
    ...active,
    next: { offer: lite, from, until },
    history: [{ kind: 'approve', at: Date.now(), offer: lite, until, pricePaid: 249 }],
  });
  await click('Refresh status');
  expect(page()).toContain('Next term approved');
  expect(page()).toContain('Confirmed amount ฿249');
  expect(page()).not.toContain('Renew or change plan');
  expect(page()).not.toContain('returns to Free');
});

it('shows Full Option in Thai without plan limits, upsells or actions on existing houses', async () => {
  respond({ managed: false, trialAvailable: false, usage: { ...usage, members: 125, rooms: 12 } });
  await mount();
  expect(page()).toContain('สิทธิ์เดิม · Full Option');
  expect(page()).toContain('ทุกห้องเลือกใช้เครื่องมือได้ครบ');
  expect(page()).not.toContain('Free');
  expect(page()).not.toContain('125 / 8');
  expect(page()).not.toContain('เลือกแพ็กเกจ');
  expect(host.querySelector('.subscription button')).toBeNull();
  expect([...host.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['/pricing']);
});

it('explains Full Option in English without a purchase or trial', async () => {
  language.value = 'en';
  respond({ managed: false, trialAvailable: false });
  await mount();
  expect(page()).toContain('Full Option · Existing house');
  expect(page()).toContain('All tools remain available in every room');
  expect(host.querySelector('.subscription button')).toBeNull();
  expect(request.mock.calls.map(([, options]) => options?.method)).toEqual(['GET']);
});

it('discards private details on a conflicting write and only sends GET for status recovery', async () => {
  await mount();
  request.mockResolvedValueOnce(Response.json({ error: 'plan_conflict' }, { status: 409 }));
  await click('เริ่มทดลอง Lite');
  await click('ยืนยันเริ่มทดลอง');
  expect(page()).toContain('ข้อมูลแพ็กเกจเปลี่ยนแล้ว');
  expect(page()).not.toContain('7 / 8');
  await click('โหลดข้อมูลล่าสุด');
  expect(request.mock.calls.map(([, options]) => options?.method)).toEqual(['GET', 'POST', 'GET']);
});

it('hides previous usage after an ownership change and rejects malformed server data', async () => {
  await mount();
  request.mockResolvedValueOnce(Response.json({ error: 'owner_only' }, { status: 403 }));
  await click('อัปเดตข้อมูล');
  expect(page()).toContain('เฉพาะเจ้าของบ้านที่ลงชื่อเข้าใช้เท่านั้น');
  expect(page()).not.toContain('7 / 8');
  request.mockResolvedValueOnce(Response.json({ ...base, current: {} }));
  await click('โหลดข้อมูลล่าสุด');
  expect(page()).toContain('ตรวจสอบสถานะไม่ได้');
  expect(page()).not.toContain('เริ่มทดลอง Lite');
});

it('aborts stale requests when switching houses', async () => {
  let finish!: (value: Response) => void;
  request.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await mount();
  await mount('second');
  expect(request.mock.calls[0]![1]!.signal?.aborted).toBe(true);
  await act(() => finish(Response.json({ ...base, current: team })));
  expect(page()).not.toContain('Team');
  expect(page()).toContain('7 / 8');
});
