import { quote, type SubscriptionView } from '@tangwong/protocol/plans';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MonitorPlan } from '../src/ui/MonitorPlan';

const host = document.createElement('div');
const request = vi.fn<typeof fetch>();
const denied = vi.fn();
const current = quote({ plan: 'free', cycle: 'month', addons: [] })!;
const order = quote({ plan: 'lite', cycle: 'month', addons: ['work'] }, true)!;
const initial: SubscriptionView = {
  managed: true,
  revision: 2,
  trial: false,
  trialAvailable: false,
  current,
  usage: { members: 6, rooms: 1, seconds: 0, bytes: 1234 },
  history: [],
  pending: { id: 'item', at: Date.now(), offer: order },
};
function button(label: string) {
  const match = Array.from(host.querySelectorAll('button')).find((b) => b.textContent === label);
  if (!match) throw new Error(label);
  return match;
}
async function click(label: string) {
  await act(() => button(label).click());
  await act(() => new Promise<void>((done) => setTimeout(done, 0)));
}
function amount(value: string) {
  const input = host.querySelector('input')!;
  act(() => {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
beforeEach(() => {
  denied.mockReset();
  vi.stubGlobal(
    'fetch',
    request.mockReset().mockImplementation(async () => Response.json(initial)),
  );
  document.body.append(host);
  act(() => render(<MonitorPlan id="house" denied={denied} />, host));
});
afterEach(() => {
  act(() => render(null, host));
  host.remove();
  vi.unstubAllGlobals();
});
it('loads on demand, requires a matching amount and confirms the server quote without changing it', async () => {
  expect(request).not.toHaveBeenCalled();
  await click('ตรวจแพ็กเกจและคำขอ');
  expect(host.textContent).toContain('Lite + Work');
  amount('149');
  expect(button('อนุมัติ').disabled).toBe(true);
  amount('348');
  await click('อนุมัติ');
  expect(request).toHaveBeenCalledOnce();
  await click('กลับ');
  await click('อนุมัติ');
  await click('ยืนยันรายการ');
  const [path, params] = request.mock.calls[1]!;
  expect(path).toBe('/api/monitor/houses/house/subscription');
  expect(JSON.parse(params?.body as string)).toEqual({
    action: 'approve',
    revision: 2,
    id: 'item',
    amount: 348,
    promo: true,
  });
  expect(host.textContent).toContain('บันทึกการเปลี่ยนแปลงแล้ว');
});
it('keeps Full Option houses read-only even if stale order data is present', async () => {
  request.mockResolvedValueOnce(Response.json({ ...initial, managed: false, revision: 0 }));
  await click('ตรวจแพ็กเกจและคำขอ');
  expect(host.textContent).toContain('สิทธิ์เดิม · Full Option');
  expect(host.textContent).not.toContain('Free');
  expect(host.textContent).not.toContain('Lite + Work');
  expect(host.querySelector('input')).toBeNull();
  expect(Array.from(host.querySelectorAll('button'), (b) => b.textContent)).toEqual(['โหลดใหม่']);
  expect(request).toHaveBeenCalledOnce();
  expect(request.mock.calls[0]![1]?.method ?? 'GET').toBe('GET');
});
it('refreshes on stale writes and clears the monitor after losing operator access', async () => {
  await click('ตรวจแพ็กเกจและคำขอ');
  await click('ปฏิเสธ');
  expect(request).toHaveBeenCalledOnce();
  request.mockResolvedValueOnce(Response.json({ error: 'plan_conflict' }, { status: 409 }));
  await click('ยืนยันรายการ');
  expect(host.textContent).toContain('คำขอมีการเปลี่ยนแปลง');
  await vi.waitFor(() => expect(host.textContent).toContain('Lite + Work'));
  await click('ปฏิเสธ');
  request.mockResolvedValueOnce(new Response(null, { status: 403 }));
  await click('ยืนยันรายการ');
  expect(denied).toHaveBeenCalledOnce();
});
