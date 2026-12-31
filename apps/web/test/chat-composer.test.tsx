import { MAX_FILE_BYTES } from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { api } from '../src/lib/api';
import { HouseSession } from '../src/lib/house';
import { MAX_DRAFTS, MAX_PENDING } from '../src/lib/pending';
import { toasts } from '../src/lib/store';
import { Composer, type ComposerApi } from '../src/ui/ChatComposer';

const host = document.createElement('div');
const text = () => host.querySelector('textarea')!;
const attachment = new File(['draft'], 'draft.txt');
const send = vi.fn();
const ref: { current: ComposerApi | null } = { current: null };
const mount = (house: HouseSession, key = 'room:1') =>
  act(() => {
    render(null, host);
    render(
      <Composer
        house={house}
        draftKey={key}
        label="ข้อความ"
        placeholder=""
        people={[]}
        attach={!key.startsWith('dm:')}
        where={{ ch: 1, parent: 4 }}
        onSend={send}
        apiRef={ref}
      />,
      host,
    );
  });
const write = (value: string) =>
  act(() => {
    text().value = value;
    text().dispatchEvent(new Event('input', { bubbles: true }));
  });
const submit = () =>
  act(async () => {
    host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.advanceTimersByTimeAsync(0);
  });

beforeEach(() => {
  vi.useFakeTimers();
  send.mockClear();
});
afterEach(() => {
  act(() => render(null, host));
  toasts.value = [];
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('keeps text and staged files only in this conversation of this house session', () => {
  const session = new HouseSession('one', 'alice');
  mount(session);
  write('private draft');
  act(() => ref.current!.stage([attachment]));
  mount(session, 'dm:bob');
  act(() => ref.current!.stage([attachment]));
  expect(host.querySelector('input[type=file]')).toBeNull();
  expect(host.querySelector('.cchip')).toBeNull();
  expect(text().value).toBe('');
  for (const other of [new HouseSession('two', 'alice'), new HouseSession('one', 'bob')]) {
    mount(other);
    expect(text().value).toBe('');
    expect(host.querySelector('.cchip')).toBeNull();
  }
  mount(session);
  expect(text().value).toBe('private draft');
  expect(host.textContent).toContain('draft.txt');
  session.close();
  expect(session.drafts.get('room:1')).toBeUndefined();
});

it('retries just the failed file in the original thread before sending the caption once', async () => {
  const house = new HouseSession('one', 'alice');
  const second = new File(['x'], 'second.txt');
  const ok = { name: 'f', id: 'f', by: 'alice', uid: 'alice', at: 1, size: 1, type: 'text/plain' };
  const upload = vi
    .spyOn(api, 'upload')
    .mockResolvedValueOnce(ok)
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue(ok);
  mount(house);
  write('caption');
  act(() => ref.current!.stage([attachment, second]));
  await submit();
  expect(send).not.toHaveBeenCalled();
  mount(house);
  expect(text().value).toBe('caption');
  expect(host.querySelectorAll('.cchip')).toHaveLength(1);
  expect(host.textContent).toContain('second.txt');
  await submit();
  expect(upload.mock.calls.map(([, file]) => file)).toEqual([attachment, second, second]);
  expect(upload).toHaveBeenLastCalledWith('one', second, { ch: 1, parent: 4 });
  expect(send).toHaveBeenCalledExactlyOnceWith('caption');
  expect(house.drafts.get('room:1')).toBeUndefined();
});

it.each(['', 'caption'])(
  'keeps the next message typed while a file with caption "%s" is uploading',
  async (caption) => {
    const house = new HouseSession('one', 'alice');
    const ok = { name: 'f', id: 'f', by: 'alice', uid: 'alice', at: 1, size: 1, type: 'text/plain' };
    let finish!: () => void;
    const gate = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const upload = vi.spyOn(api, 'upload').mockImplementation(async () => {
      await gate;
      return ok;
    });
    mount(house);
    write(caption);
    act(() => ref.current!.stage([attachment]));
    await submit();
    expect(upload).toHaveBeenCalledOnce();
    write('next message');
    await act(async () => {
      finish();
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(send.mock.calls).toEqual(caption ? [[caption]] : []);
    expect(text().value).toBe('next message');
    expect(house.drafts.get('room:1')).toEqual({ text: 'next message', files: [] });
    await submit();
    expect(send.mock.calls).toEqual(caption ? [[caption], ['next message']] : [['next message']]);
    expect(upload).toHaveBeenCalledOnce();
    expect(house.drafts.get('room:1')).toBeUndefined();
  },
);

it('does not start the next file or resurrect a failed upload after the session closes', async () => {
  const house = new HouseSession('one', 'alice');
  const upload = vi.spyOn(api, 'upload').mockImplementation(async () => {
    house.close();
    throw new Error('offline');
  });
  mount(house);
  write('private draft');
  act(() => ref.current!.stage([attachment, new File(['private'], 'next.txt')]));
  await submit();
  expect(upload).toHaveBeenCalledOnce();
  expect(house.drafts.get('room:1')).toBeUndefined();
  expect(send).not.toHaveBeenCalled();
});

it('limits draft count and total staged bytes and drops a revoked room with its threads', () => {
  const { drafts } = new HouseSession('one', 'alice');
  const large = new File(['x'], 'large.txt');
  Object.defineProperty(large, 'size', { value: MAX_FILE_BYTES });
  for (let i = 1; i <= MAX_DRAFTS; i++) drafts.save(`room:${i}`, { text: 'draft' });
  drafts.save('room:1', { files: Array(MAX_PENDING).fill(large) });
  expect(drafts.save('room:3', { files: [attachment] })).toBe(false);
  expect(drafts.get('room:3')).toMatchObject({ text: 'draft', files: [] });
  drafts.save('thr:room:1:7', { text: 'reply' });
  expect(drafts.get('room:2')).toBeUndefined();
  drafts.forgetRoom(1);
  expect(drafts.get('room:1')).toBeUndefined();
  expect(drafts.get('thr:room:1:7')).toBeUndefined();
  expect(drafts.get('room:10')?.text).toBe('draft');
  expect(drafts.save('room:3', { files: [attachment] })).toBe(true);
});

it('sends a staged picture of a private chat to that person only', async () => {
  const house = new HouseSession('one', 'alice');
  const ok = { name: 'f', id: 'f', by: 'alice', uid: 'alice', at: 1, size: 1, type: 'image/png' };
  const upload = vi.spyOn(api, 'upload').mockResolvedValue(ok);
  act(() => {
    render(
      <Composer
        house={house}
        draftKey="dm:bob"
        label="ข้อความ"
        placeholder=""
        people={[]}
        attach
        where={{ dm: 'bob' }}
        onSend={send}
        apiRef={ref}
      />,
      host,
    );
  });
  expect(host.querySelector('input[type=file]')).not.toBeNull();
  act(() => ref.current!.stage([new File(['png'], 'pic.png', { type: 'image/png' })]));
  await submit();
  expect(upload).toHaveBeenCalledExactlyOnceWith('one', expect.any(File), { dm: 'bob' });
});

it('locks live broadcast while the recorder is open and releases it when switching conversations', () => {
  const house = new HouseSession('one', 'alice');
  const release = vi.fn();
  const hold = vi.fn().mockReturnValueOnce(undefined).mockReturnValueOnce(release);
  house.holdForClip = hold;
  mount(house);
  const clip = () => act(() => host.querySelector<HTMLButtonElement>('button[title^="อัดคลิป"]')!.click());
  clip();
  expect(hold).toHaveBeenCalledOnce();
  expect(release).not.toHaveBeenCalled();
  clip();
  expect(hold).toHaveBeenCalledTimes(2);
  mount(house, 'dm:bob');
  expect(release).toHaveBeenCalledOnce();
});
