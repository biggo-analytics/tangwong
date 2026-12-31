import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HouseSession } from '../src/lib/house';
import { Composer } from '../src/ui/ChatComposer';
import { FileCard } from '../src/ui/Files';

// The chat follows its newest line whenever something in it changes its height. A loading text that came and went while
// one of these windows opened moved the messages twice within a frame, which browsers report as an error of the page.
const host = document.createElement('div');
const press = (name: string) =>
  act(() => [...host.querySelectorAll('button')].find((b) => b.textContent === name)!.click());
const opened = (text: string) =>
  vi.waitFor(() => expect(document.querySelector('[role=dialog]')?.textContent).toContain(text), { timeout: 5000 });

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise(() => {})),
  );
  document.body.append(host);
});
afterEach(() => {
  act(() => render(null, host));
  host.remove();
  vi.unstubAllGlobals();
});

it('plays a clip in a window and leaves its message as it was', async () => {
  const file = { id: 'f1', name: 'clip.wav', by: 'ต้น', uid: 'u1', at: 1, size: 3, type: 'audio/wav' };
  act(() => render(<FileCard house="one" file={file} />, host));
  const message = host.innerHTML;
  press('เล่นคลิป');
  expect(host.innerHTML).toBe(message);
  await opened('กำลังโหลดคลิป');
  expect(host.innerHTML).toBe(message);
});

it('opens the recorder in a window and leaves the composer as it was', async () => {
  const house = new HouseSession('one', 'alice');
  house.holdForClip = () => () => {};
  act(() =>
    render(
      <Composer house={house} draftKey="room:0" label="ข้อความ" placeholder="" people={[]} attach onSend={vi.fn()} />,
      host,
    ),
  );
  const composer = host.innerHTML;
  press('อัดคลิป');
  expect(host.innerHTML).toBe(composer);
  await opened('อัดคลิปอธิบายงาน');
  expect(host.innerHTML).toBe(composer);
  house.close();
});
