import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TaskStore } from '../src/lib/tasks';
import { bind, type Card, type Field, type FieldValue } from '../src/ui/tasks/data';
import { FieldInput, fieldText, valueText } from '../src/ui/tasks/values';

const field = (type: Field['type']): Field => ({
  id: '7',
  name: 'งาน',
  type,
  opts: ['ใหม่', 'รอ'],
  front: true,
  pos: 'a',
});
const card = (value?: FieldValue) => ({ id: '14', fields: value === undefined ? {} : { '7': value } }) as Card;
const sent = vi.fn();
let root: HTMLElement;
beforeEach(() => {
  sent.mockClear();
  bind(new TaskStore(sent), 'me', []);
  root = document.createElement('div');
  document.body.append(root);
});
afterEach(async () => {
  await act(() => render(null, root));
  root.remove();
});
const show = async (type: Field['type'], value?: FieldValue, disabled = false) => {
  await act(() => render(<FieldInput f={field(type)} k={card(value)} disabled={disabled} />, root));
  return root.querySelector<HTMLInputElement | HTMLSelectElement>('[aria-label="งาน"]')!;
};
const packet = (value: FieldValue | null) => ({ t: 'tk.val.set', card: 14, field: 7, value });

it('distinguishes a missing value from zero and formats dates and flags on the card', () => {
  for (const empty of [undefined, false, '']) expect(fieldText(field('check'), card(empty))).toBe('');
  expect(valueText(field('number'), card(0))).toBe('0');
  expect(fieldText(field('number'), card(0))).toBe('งาน: 0');
  expect(fieldText(field('check'), card(true))).toBe('งาน ✓');
  expect(fieldText(field('date'), card('2028-02-29'))).toBe('งาน: 29 ก.พ.');
  expect(fieldText(field('drop'), card('รอ'))).toBe('งาน: รอ');
});

it.each([
  ['number', '0', 0],
  ['number', '-1.25', -1.25],
  ['text', '  งานใหม่  ', 'งานใหม่'],
  ['text', '   ', null],
  ['date', '2028-02-29', '2028-02-29'],
] as const)('saves %s input %j once across Enter, blur and unmount', async (type, text, value) => {
  const input = await show(type);
  expect(input.type).toBe(type);
  input.focus();
  await act(() => {
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(sent).not.toHaveBeenCalled();
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  expect(sent).toHaveBeenCalledWith(packet(value));
  input.blur();
  await act(() => render(null, root));
  expect(sent).toHaveBeenCalledOnce();
});

it('sends true or null for a tick box and the chosen label or null for a list', async () => {
  const check = (await show('check')) as HTMLInputElement;
  expect(check.checked).toBe(false);
  check.click();
  check.click();
  const select = await show('drop', 'ใหม่');
  expect(select.value).toBe('ใหม่');
  for (const option of ['รอ', '']) {
    select.value = option;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }
  expect(sent.mock.calls.map(([msg]) => msg)).toEqual([true, null, 'รอ', null].map(packet));
});

it('keeps every control disabled on a read-only card without sending changes', async () => {
  for (const type of ['check', 'number', 'text', 'date', 'drop'] as const) {
    const control = await show(type, undefined, true);
    expect(control.disabled).toBe(true);
    control.click();
  }
  expect(sent).not.toHaveBeenCalled();
});
