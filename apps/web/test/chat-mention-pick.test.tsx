import type { Member } from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { HouseSession } from '../src/lib/house';
import { Composer } from '../src/ui/ChatComposer';

const host = document.createElement('div');
document.body.append(host);
const box = () => host.querySelector('textarea')!;
const people = [
  { uid: 'u1', name: 'แพรว' },
  { uid: 'u2', name: 'บอย' },
] as Member[];
const send = vi.fn();
const mount = (all: boolean) =>
  act(() => {
    render(
      <Composer
        house={new HouseSession('h', 'me')}
        draftKey="room:1"
        label="ข้อความ"
        placeholder=""
        people={people}
        all={all}
        attach={false}
        onSend={send}
      />,
      host,
    );
  });
const type = (value: string) =>
  act(() => {
    box().value = value;
    box().setSelectionRange(value.length, value.length);
    box().dispatchEvent(new Event('input', { bubbles: true }));
  });
const key = (k: string) =>
  act(() => {
    const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
    box().dispatchEvent(e);
    box().dispatchEvent(new KeyboardEvent('keyup', { key: k, bubbles: true }));
  });
const options = () => [...host.querySelectorAll('[role=option]')];
const chosen = () => options().findIndex((o) => o.getAttribute('aria-selected') === 'true');

afterEach(() => {
  act(() => render(null, host));
  send.mockClear();
});

it('the @ list starts with everyone, the arrows move through it, Esc closes it', () => {
  mount(true);
  type('@');
  expect(options().map((o) => o.textContent)).toEqual([
    expect.stringContaining('ทุกคน'),
    expect.stringContaining('แพรว'),
    expect.stringContaining('บอย'),
  ]);
  expect(chosen()).toBe(0);
  key('ArrowDown');
  expect(chosen()).toBe(1);
  key('ArrowDown');
  expect(chosen()).toBe(2);
  key('ArrowUp');
  expect(chosen()).toBe(1);
  key('Escape');
  expect(options()).toHaveLength(0);
});

it('Enter or Tab picks the chosen one and the sent text carries the <@all> token', async () => {
  mount(true);
  type('ฟัง @');
  key('Enter');
  expect(box().value).toBe('ฟัง @ทุกคน ');
  type('ฟัง @บ');
  key('Tab');
  expect(box().value).toBe('ฟัง @บอย ');
  type('ฟัง @ทุก');
  key('Enter');
  await act(async () => {
    box().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  });
  expect(send).toHaveBeenCalledWith('ฟัง <@all>');
});

it('a private chat does not offer everyone', () => {
  mount(false);
  type('@');
  expect(options().map((o) => o.textContent)).toEqual([
    expect.stringContaining('แพรว'),
    expect.stringContaining('บอย'),
  ]);
});
