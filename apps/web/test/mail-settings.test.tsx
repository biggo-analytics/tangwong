import {
  MAIL_DEFAULT,
  MAIL_TOPIC_TEXT,
  MAIL_TOPICS,
  type MailTopic,
  type MailSettings as Settings,
} from '@tangwong/protocol/mail';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { language } from '../src/lib/i18n';
import { toasts } from '../src/lib/store';
import { MailSettings } from '../src/ui/MailSettings';

const host = document.createElement('div');
const mine = (over: Partial<Settings> = {}): Settings => ({
  on: true,
  address: null,
  topics: { ...MAIL_DEFAULT },
  quiet: [],
  ...over,
});
const flush = () => act(() => new Promise<void>((ok) => setTimeout(ok, 0)));

/** What the server says to each call, in order; the first is the settings as they are. */
async function open(answers: (Settings | { error: string; status: number })[], house?: string) {
  const calls: { path: string; body: unknown }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    calls.push({ path: String(input), body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const answer = answers.shift()!;
    return 'error' in answer
      ? Response.json({ error: answer.error }, { status: answer.status })
      : Response.json(answer);
  });
  await act(() => render(<MailSettings house={house} />, host));
  await flush();
  return calls;
}
const button = (name: string) => [...host.querySelectorAll('button')].find((b) => b.textContent === name)!;
const press = async (name: string) => {
  await act(() => button(name).click());
  await flush();
};
const type = (value: string) =>
  act(() => {
    const field = host.querySelector<HTMLInputElement>('form input')!;
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
const submit = async () => {
  await act(() => {
    host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  await flush();
};
const switches = () =>
  [...host.querySelectorAll<HTMLInputElement>('input.tg')].map((s) => [s.getAttribute('aria-label'), s.checked]);
/** A switch for each topic, on for all but these. */
const topics = (...off: MailTopic[]) => MAIL_TOPICS.map((t) => [MAIL_TOPIC_TEXT[t][0], !off.includes(t)]);

beforeEach(() => {
  document.body.append(host);
  language.value = 'th';
  toasts.value = [];
});
afterEach(async () => {
  await act(() => render(null, host));
  host.remove();
  vi.restoreAllMocks();
});

it('shows nothing where the site sends no mail, or when the settings could not be read', async () => {
  await open([mine({ on: false })]);
  expect(host.innerHTML).toBe('');
  await act(() => render(null, host));
  await open([{ error: 'no_session', status: 401 }]);
  expect(host.innerHTML).toBe('');
});

it('lets an address be removed also after the site stopped sending mail', async () => {
  const calls = await open([mine({ on: false, address: 'me@example.test' }), mine({ on: false })]);
  expect(host.textContent).toContain('ตอนนี้เว็บหยุดส่งอีเมลทั้งหมด');
  expect(switches()).toEqual([]);
  expect([...host.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['เอาออก']);
  await press('เอาออก');
  await press('ยืนยันเอาออก');
  expect(calls.at(-1)).toEqual({ path: '/api/me/email/remove', body: {} });
  expect(host.innerHTML).toBe('');
});

it('asks for an address, then for the code that was sent there, and says what went wrong', async () => {
  const pending = { address: 'me@example.test', until: Date.now() + 900_000, again: Date.now() + 60_000 };
  const calls = await open([
    mine({ suggest: 'linked@example.test' }),
    { error: 'mail_address', status: 400 },
    mine({ pending }),
    { error: 'mail_code_wrong', status: 400 },
    mine({ address: 'me@example.test' }),
  ]);
  // the address of a linked sign-in is only a proposal
  expect(host.querySelector<HTMLInputElement>('form input')!.value).toBe('linked@example.test');
  await submit();
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('ลองอีเมลอื่น');
  await type(' me@example.test ');
  await submit();
  expect(calls.at(-1)).toEqual({ path: '/api/me/email', body: { address: 'me@example.test' } });
  expect(host.querySelector('[role="alert"]')).toBeNull();
  expect(host.textContent).toContain('ส่งไปที่ me@example.test แล้ว');
  const again = [...host.querySelectorAll('button')].find((b) => b.textContent?.startsWith('ส่งใหม่ได้ใน'))!;
  expect(again.disabled).toBe(true);

  await type('12 34x56');
  expect(host.querySelector<HTMLInputElement>('form input')!.value).toBe('123456');
  await submit();
  expect(host.querySelector('[role="alert"]')?.textContent).toBe('รหัสไม่ถูกต้อง');
  await submit();
  expect(calls.at(-1)).toEqual({ path: '/api/me/email/confirm', body: { code: '123456' } });
  expect(toasts.value.map((t) => t.text)).toEqual(['ยืนยันอีเมลแล้ว']);
  expect(host.querySelector('form')).toBeNull();
  expect(host.textContent).toContain('ยืนยันแล้ว เห็นได้แค่คุณ');
  expect(switches()).toEqual(topics());
});

it('counts down until another code may be asked for', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  try {
    const pending = { address: 'me@example.test', until: Date.now() + 900_000, again: Date.now() + 2000 };
    await open([mine({ pending })]);
    expect(host.textContent).toContain('ส่งใหม่ได้ใน 2 วินาที');
    await act(() => void vi.advanceTimersByTime(1000));
    expect(host.textContent).toContain('ส่งใหม่ได้ใน 1 วินาที');
    await act(() => void vi.advanceTimersByTime(1000));
    expect(button('ส่งรหัสใหม่').disabled).toBe(false);
    // another address instead
    await press('ใช้อีเมลอื่น');
    expect(host.querySelector('input[type="email"]')).not.toBeNull();
    await press('ยกเลิก');
    expect(host.querySelector('input[type="email"]')).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

it('switches topics and this house, tries the address and removes it after a second press', async () => {
  const address = 'me@example.test';
  const house = 'abcdefghij';
  const calls = await open(
    [
      mine({ address }),
      mine({ address, topics: { ...MAIL_DEFAULT, report: false } }),
      mine({ address, quiet: [house] }),
      mine({ address }),
      mine(),
    ],
    house,
  );
  const flip = async (name: string) => {
    await act(() => host.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`)!.click());
    await flush();
  };
  await flip('เรื่องที่แจ้งทีมงาน');
  expect(switches()).toEqual([...topics('report'), ['รับอีเมลจากบ้านนี้', true]]);
  await flip('รับอีเมลจากบ้านนี้');
  expect(switches().at(-1)).toEqual(['รับอีเมลจากบ้านนี้', false]);
  await press('ลองส่ง');
  expect(toasts.value.map((t) => t.text)).toEqual(['ส่งแล้ว ดูในกล่องจดหมาย']);
  await press('เอาออก');
  expect(host.textContent).toContain(address);
  await press('ยืนยันเอาออก');
  expect(host.textContent).not.toContain(address);
  expect(calls.slice(1)).toEqual([
    { path: '/api/me/email/topics', body: { topics: { report: false } } },
    { path: '/api/me/email/topics', body: { house: { id: house, on: false } } },
    { path: '/api/me/email/test', body: {} },
    { path: '/api/me/email/remove', body: {} },
  ]);
});

it('says when mail to the address comes back, in English too', async () => {
  language.value = 'en';
  await open([mine({ address: 'me@example.test', trouble: true }), { error: 'mail_many', status: 429 }]);
  expect(host.textContent).toContain('Mail to it came back');
  expect(button('Send a test')).toBeUndefined();
  await press('Confirm again');
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('enough for today');
  await press('Change');
  expect(host.querySelector('input[type="email"]')).not.toBeNull();
  expect(host.querySelector('[role="alert"]')).toBeNull();
});
