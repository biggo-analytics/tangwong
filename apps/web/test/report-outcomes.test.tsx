import type { MyReport } from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const myReportsApi = vi.fn<() => Promise<{ reports: MyReport[] }>>();
vi.mock('../src/lib/api', async (original) => {
  const real = await original<typeof import('../src/lib/api')>();
  return { ...real, api: { ...real.api, myReports: () => myReportsApi() } };
});

import {
  clearReportNews,
  loadReportNews,
  markReportsSeen,
  myReports,
  reportNews,
  reportsChanged,
} from '../src/lib/report-news';
import { me } from '../src/lib/store';
import { SupportDialog } from '../src/modules/support';

const item = (over: Partial<MyReport>): MyReport => ({
  id: 'aaaaaaaaaaaaaaaa',
  category: 'bug',
  status: 'open',
  reply: '',
  created: Date.now() - 1000,
  closed: null,
  ...over,
});
const flush = () => act(async () => void (await new Promise((r) => setTimeout(r, 0))));

beforeEach(() => {
  localStorage.clear();
  me.value = { uid: 'u1', name: 'ก' } as never;
  myReportsApi.mockReset();
  reportsChanged();
  reportNews.value = 0;
});

it('counts only closed reports whose result was not shown yet, and asks once per page load', async () => {
  myReportsApi.mockResolvedValue({
    reports: [item({ id: 'a1', status: 'fixed' }), item({ id: 'a2', status: 'wontfix' }), item({ id: 'a3' })],
  });
  await loadReportNews();
  await loadReportNews();
  expect(myReportsApi).toHaveBeenCalledTimes(1);
  expect(reportNews.value).toBe(2);
  markReportsSeen(myReports.value ?? []);
  expect(reportNews.value).toBe(0);
  // the same results are no news on the next page load, a changed one is
  reportsChanged();
  myReportsApi.mockResolvedValue({
    reports: [item({ id: 'a1', status: 'fixed' }), item({ id: 'a2', status: 'fixed' }), item({ id: 'a3' })],
  });
  await loadReportNews();
  expect(reportNews.value).toBe(1);
});

it('stays quiet and may ask again when the list cannot be read', async () => {
  myReportsApi.mockRejectedValueOnce(new Error('no session'));
  await loadReportNews();
  expect(reportNews.value).toBe(0);
  myReportsApi.mockResolvedValueOnce({ reports: [item({ status: 'fixed' })] });
  await loadReportNews();
  expect(reportNews.value).toBe(1);
});

const root = document.createElement('div');
afterEach(() => act(() => render(null, root)));
const dialog = () => {
  act(() => render(<SupportDialog open onClose={() => {}} />, root));
  return root;
};
const tab = (name: RegExp) =>
  [...root.querySelectorAll('[role=tab]')].find((t) => name.test(t.textContent ?? '')) as HTMLElement;

it('shows the list only in its own tab, with the reply as text', async () => {
  myReportsApi.mockResolvedValue({
    reports: [item({ status: 'fixed', reply: '<b>ลองใหม่</b>', closed: Date.now() }), item({ id: 'bbbbbbbbbbbbbbbb' })],
  });
  dialog();
  expect(root.querySelector('textarea')).not.toBeNull();
  expect(root.querySelector('.support-mine')).toBeNull();
  await act(() => tab(/เรื่องที่ฉันแจ้ง/).click());
  await flush();
  expect(root.querySelector('textarea')).toBeNull();
  expect(root.querySelectorAll('.support-item')).toHaveLength(2);
  expect(root.querySelector('.support-reply')?.textContent).toContain('<b>ลองใหม่</b>');
  expect(root.querySelector('.support-reply b')).toBeNull();
  expect(root.textContent).toContain('แก้แล้ว');
  expect(root.textContent).toContain('รอดำเนินการ');
  await act(() => tab(/แจ้งเรื่องใหม่/).click());
  expect(root.querySelector('.support-mine')).toBeNull();
});

it('says so when nothing was reported and when the list cannot be loaded', async () => {
  myReportsApi.mockResolvedValueOnce({ reports: [] });
  dialog();
  await act(() => tab(/เรื่องที่ฉันแจ้ง/).click());
  await flush();
  expect(root.textContent).toContain('ยังไม่เคยแจ้งเรื่อง');
  await act(() => render(null, root));
  myReportsApi.mockRejectedValueOnce(new Error('x'));
  dialog();
  await act(() => tab(/เรื่องที่ฉันแจ้ง/).click());
  await flush();
  expect(root.querySelector('[role=alert]')?.textContent).toContain('อ่านรายการไม่ได้');
});

it('never shows the list or seen-state of one person to the next account on the same browser', async () => {
  myReportsApi.mockResolvedValue({ reports: [item({ id: 'a1', status: 'fixed' })] });
  await loadReportNews();
  expect(reportNews.value).toBe(1);
  markReportsSeen(myReports.value ?? []);
  me.value = { uid: 'u2', name: 'ข' } as never;
  await loadReportNews();
  expect(myReportsApi).toHaveBeenCalledTimes(2);
  expect(reportNews.value).toBe(1); // u2 has not seen it, u1's seen-state is not u2's
  clearReportNews();
  expect(myReports.value).toBeNull();
  // a response that arrives after a switch is dropped
  let late: (v: { reports: MyReport[] }) => void = () => {};
  myReportsApi.mockReturnValueOnce(new Promise((r) => (late = r)));
  const pending = loadReportNews();
  me.value = null;
  late({ reports: [item({ status: 'fixed' })] });
  await pending;
  expect(myReports.value).toBeNull();
  expect(reportNews.value).toBe(0);
});
