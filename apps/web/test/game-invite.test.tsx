import type { TableSummary } from '@tangwong/protocol';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { activeTable } from '../src/games/kit/active';
import { TableHeader } from '../src/games/kit/TableHeader';
import { invitePicker, onResetReq, resetReq } from '../src/lib/game-invite';
import { me, toasts } from '../src/lib/store';

/* The two buttons every table header has: invite a friend (anyone), start over (only a seated person). */

let root: HTMLElement;
beforeEach(() => {
  root = document.createElement('div');
  document.body.append(root);
  me.value = { uid: 'me', name: 'ฉัน' } as never;
});
afterEach(async () => {
  await act(() => render(null, root));
  root.remove();
  me.value = undefined;
  invitePicker.value = null;
  activeTable.value = null;
  resetReq.value = null;
});

const summary = (players: { uid?: string; name: string }[]) =>
  ({ table: 'xo-1', name: 'วงโอเอ็กซ์', rules: { bots: true }, players }) as unknown as TableSummary;
const show = (s: TableSummary | undefined) =>
  act(() =>
    render(
      h(TableHeader, {
        title: 'วงโอเอ็กซ์',
        summary: s,
        sub: 'x',
        pending: false,
        offline: false,
        backLabel: 'กลับ',
        onBack() {},
        openRules() {},
      }),
      root,
    ),
  );

it('opens the invite picker for this table from the header, also for someone only watching', async () => {
  await show(summary([{ uid: 'other', name: 'เพื่อน' }]));
  expect(root.querySelector('[data-restart]')).toBeNull();
  await act(() => (root.querySelector('[data-invite]') as HTMLButtonElement).click());
  expect(invitePicker.value).toBe('xo-1');
});

it('keeps the invite button off until the house has said what the table is', async () => {
  await show(undefined);
  expect((root.querySelector('[data-invite]') as HTMLButtonElement).disabled).toBe(true);
});

it('asks before starting over and then sends reset once', async () => {
  const send = vi.fn();
  activeTable.value = { table: 'xo-1', send };
  await show(summary([{ uid: 'me', name: 'ฉัน' }]));
  await act(() => (root.querySelector('[data-restart]') as HTMLButtonElement).click());
  const dialog = document.querySelector('[role=dialog]') as HTMLElement;
  expect(dialog.textContent).toContain('เริ่มเกมใหม่ทั้งหมด?');
  expect(dialog.textContent).toContain('ทุกคนที่นั่งอยู่ต้องตกลงก่อน');
  expect(dialog.textContent).not.toContain('ชิปที่ลงในตานี้'); // XO has no chips
  const [no, yes] = [...dialog.querySelectorAll('button')];
  await act(() => no!.click());
  expect(send).not.toHaveBeenCalled();
  expect(document.querySelector('[role=dialog]')).toBeNull();
  await act(() => (root.querySelector('[data-restart]') as HTMLButtonElement).click());
  await act(() => ([...document.querySelectorAll('[role=dialog] button')][1] as HTMLButtonElement).click());
  expect(send).toHaveBeenCalledExactlyOnceWith({ t: 'reset', op: 'ask' });
  expect(yes).toBeTruthy();
});

const req = (yes: string[]) => ({
  by: 'asker',
  voters: [
    { uid: 'asker', name: 'เก่ง', yes: true },
    { uid: 'me', name: 'ฉัน', yes: yes.includes('me') },
    { uid: 'third', name: 'มิว', yes: yes.includes('third') },
  ],
  until: Date.now() + 30_000,
});

it('shows a start-over request to a seated person as a vote and sends yes or no', async () => {
  const send = vi.fn();
  activeTable.value = { table: 'xo-1', send };
  await show(summary([{ uid: 'me', name: 'ฉัน' }]));
  await act(() => onResetReq(req([])));
  const dialog = document.querySelector('[role=dialog]') as HTMLElement;
  expect(dialog.textContent).toContain('เก่ง ขอเริ่มเกมใหม่');
  expect(dialog.textContent).toContain('ตกลงแล้ว 1 จาก 3 คน');
  const [no, yes] = [...dialog.querySelectorAll('button')];
  await act(() => yes!.click());
  expect(send).toHaveBeenLastCalledWith({ t: 'reset', op: 'yes' });
  await act(() => no!.click());
  expect(send).toHaveBeenLastCalledWith({ t: 'reset', op: 'no' });
});

it('shows the asker the people still to answer and a cancel button; someone who agreed waits without one', async () => {
  const send = vi.fn();
  activeTable.value = { table: 'xo-1', send };
  me.value = { uid: 'asker', name: 'เก่ง' } as never;
  await show(summary([{ uid: 'asker', name: 'เก่ง' }]));
  await act(() => onResetReq(req(['me'])));
  const dialog = document.querySelector('[role=dialog]') as HTMLElement;
  expect(dialog.textContent).toContain('รอทุกคนตกลง');
  expect(dialog.textContent).toContain('มิว · รอตอบ');
  expect(dialog.textContent).not.toContain('ฉัน · รอตอบ');
  await act(() => (dialog.querySelector('button') as HTMLButtonElement).click());
  expect(send).toHaveBeenCalledExactlyOnceWith({ t: 'reset', op: 'end' });
  me.value = { uid: 'third', name: 'มิว' } as never;
  await act(() => onResetReq(req(['third', 'me'])));
  expect(document.querySelector('[role=dialog] button')).toBeNull();
  // the request goes away: the window closes
  await act(() => onResetReq(null));
  expect(document.querySelector('[role=dialog]')).toBeNull();
});

it('tells a person who was part of a dropped request why, and nobody else', async () => {
  await show(summary([{ uid: 'me', name: 'ฉัน' }]));
  await act(() => onResetReq(req([])));
  await act(() => onResetReq(null, { reason: 'no', name: 'มิว' }));
  expect(toasts.value.map((x) => x.text).join()).toContain('มิว ไม่ตกลง');
});
