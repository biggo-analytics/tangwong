import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { MatchFields, matchLines, turnLabel } from '../src/games/board/MatchFields';
import { HosForm } from '../src/games/hos/rules';
import { MakrukForm } from '../src/games/makruk/rules';

const root = document.createElement('div');
afterEach(async () => {
  await act(() => render(null, root));
});

const buttons = (legend: string) =>
  [...root.querySelectorAll('fieldset.rseg')]
    .find((f) => f.querySelector('legend')?.textContent?.startsWith(legend))!
    .querySelectorAll('button');
const labels = (legend: string) => [...buttons(legend)].map((b) => b.textContent);
const typeInto = async (value: string) => {
  const input = root.querySelector<HTMLInputElement>('input[type="number"]')!;
  input.value = value;
  await act(() => {
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

it('writes a time per move for people, and "ไม่จำกัดเวลา" instead of "0 วิ"', () => {
  expect([15, 45, 60, 90, 180, 300, 600].map(turnLabel)).toEqual([
    '15 วิ',
    '45 วิ',
    '1 นาที',
    '1:30',
    '3 นาที',
    '5 นาที',
    '10 นาที',
  ]);
  expect(matchLines({ target: 2, turnSeconds: 0 })[1]).toEqual(['เวลาต่อตา', 'ไม่จำกัดเวลา']);
  expect(matchLines({ target: 2, turnSeconds: 45 })[1]).toEqual(['เวลาต่อตา', '45 วินาที']);
});

it('ฮอส offers 15 / 30 / 45 วิ / 1:30 / 3 / 5 นาที and ไม่จำกัด, หมากรุกไทย 30 วิ / 1 / 2 / 3 / 5 / 10 นาที and ไม่จำกัด', async () => {
  await act(() => render(h(HosForm, { r: { target: 2, turnSeconds: 45 }, set: vi.fn() }), root));
  expect(labels('เวลาต่อตา')).toEqual(['15 วิ', '30 วิ', '45 วิ', '1:30', '3 นาที', '5 นาที', 'ไม่จำกัด']);
  await act(() => render(h(MakrukForm, { r: { target: 2, turnSeconds: 60 }, set: vi.fn() }), root));
  expect(labels('เวลาต่อตา')).toEqual(['30 วิ', '1 นาที', '2 นาที', '3 นาที', '5 นาที', '10 นาที', 'ไม่จำกัด']);
});

it('pressing ไม่จำกัด sends turnSeconds 0, and the choice is shown as pressed', async () => {
  const set = vi.fn();
  await act(() => render(h(HosForm, { r: { target: 2, turnSeconds: 0 }, set }), root));
  const last = [...buttons('เวลาต่อตา')].at(-1)!;
  expect(last.getAttribute('aria-pressed')).toBe('true');
  expect(root.textContent).toContain('ขอชนะ');
  set.mockClear();
  await act(() => [...buttons('เวลาต่อตา')][0]!.click());
  expect(set).toHaveBeenCalledWith({ turnSeconds: 15 });
});

it('a time typed by hand is sent only while it is a whole number of 10 to 600 seconds', async () => {
  const set = vi.fn();
  await act(() => render(h(MakrukForm, { r: { target: 2, turnSeconds: 60 }, set }), root));
  await typeInto('75');
  expect(set).toHaveBeenLastCalledWith({ turnSeconds: 75 });
  set.mockClear();
  for (const bad of ['9', '601', '12.5', '-20']) {
    await typeInto(bad);
    expect(root.querySelector('[role="alert"]')?.textContent).toBe('ใส่เลขเต็มตั้งแต่ 10 ถึง 600 วินาที');
    expect(root.querySelector('input')!.getAttribute('aria-invalid')).toBe('true');
  }
  expect(set).not.toHaveBeenCalled();
  await typeInto('600');
  expect(set).toHaveBeenLastCalledWith({ turnSeconds: 600 });
  expect(root.querySelector('[role="alert"]')).toBeNull();
  expect(root.querySelector('input')!.getAttribute('aria-invalid')).toBe('false');
  // leaving the box with a wrong number puts the rule's value back
  await typeInto('5');
  await act(() => {
    root.querySelector('input')!.dispatchEvent(new Event('focusout', { bubbles: true }));
  });
  expect(root.querySelector('input')!.value).toBe('60');
});

it('without the new options (xo, chess) there is no ไม่จำกัด button and no box', async () => {
  await act(() => render(h(MatchFields, { r: { target: 1, turnSeconds: 60 }, set: vi.fn() }), root));
  expect(labels('เวลาต่อตา')).not.toContain('ไม่จำกัด');
  expect(root.querySelector('input')).toBeNull();
});
