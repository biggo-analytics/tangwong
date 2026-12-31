import { expect, it } from 'vitest';
import { type Field, oneLine, textKernel } from '../src/text-wasm';
import { bytes, scratchView, wasm } from '../src/wasm';

const BASE: Field[] = [
  ['b', 'ตั้งวง'],
  ['t', 'หัวเรื่อง'],
  ['w', 'ได้รับเพราะเปิดรับไว้'],
];
// the first field of a kind counts, so what a test adds comes first
const html = (...more: Field[]) => textKernel([...more, ...BASE], () => wasm.mail_html());
const text = (...more: Field[]) => textKernel([...more, ...BASE], () => wasm.mail_text());

it('carries Thai, emoji and a long mail across the boundary whole, one after another', () => {
  const line = 'สวัสดีครับ 👨‍👩‍👧 วันนี้ประชุม 9 โมง ';
  for (const times of [1, 3000, 2]) {
    const long = line.repeat(times);
    expect(text(['l', long])).toBe(`ตั้งวง\n\nหัวเรื่อง\n\n${long}\n\n-- \nได้รับเพราะเปิดรับไว้\n`);
    expect(html(['l', long])).toContain(`<p style="margin:0 0 12px">${long}</p>`);
  }
  // the long one made the shared memory grow: the numeric kernels still find their own part of it
  scratchView().setFloat64(0, 1.5, true);
  expect(scratchView().getFloat64(0, true)).toBe(1.5);
  expect(bytes().length).toBe(65536);
});

it('refuses a mail that the host built wrong, and one that is far too long', () => {
  expect(() => textKernel([['b', 'ตั้งวง']], () => wasm.mail_html())).toThrow('bad_text');
  expect(() => html(['a', 'ไป'], ['u', 'javascript:alert(1)'])).toThrow('bad_text');
  expect(() => text(['a', 'ไป'], ['u', 'http://evil.example/'])).toThrow('bad_text');
  expect(() => text(['l', 'x'.repeat(600_000)])).toThrow('text_too_long');
  expect(() => oneLine('x'.repeat(600_000), 10)).toThrow('text_too_long');
  // and works again right after
  expect(text()).toContain('หัวเรื่อง');
});

it('never lets typed text become markup or a link', () => {
  const typed = '<a href="https://evil.example">กด</a> evil.example me@evil.example';
  for (const tag of ['l', 'n', 'h', 't'] as const) {
    const page = html([tag, typed]);
    expect(page).not.toContain('<a href="https://evil.example">');
    expect(page).not.toContain('evil.example');
    expect(text([tag, typed])).not.toContain('evil.example');
  }
  // marks that turn the text around are dropped, a Thai abbreviation stays as it is
  expect(text(['l', 'ก\u202eข 4 ม.ค. 2570'])).toContain('\nกข 4 ม.ค. 2570\n');
});

it('cuts a subject to one line without tearing a Thai syllable', () => {
  expect(oneLine('  บ้าน\n\nของ\tเรา  ', 40)).toBe('บ้าน ของ เรา');
  expect(oneLine('', 10)).toBe('');
  const subject = 'คุณเป็นเจ้าของบ้าน “น้ำใจดี” แล้ว';
  for (let max = 1; max <= [...subject].length + 1; max++) {
    const cut = oneLine(subject, max);
    expect([...cut].length).toBeLessThanOrEqual(max);
    if (cut === subject) continue;
    expect(cut.endsWith('…')).toBe(true);
    const kept = cut.slice(0, -1);
    expect(subject.startsWith(kept)).toBe(true);
    // what follows the cut is never a mark that belongs to the last letter
    expect(subject.slice(kept.length)).not.toMatch(/^[\u0e31\u0e34-\u0e3a\u0e47-\u0e4e]/);
  }
});

it('waits longer after each failure and keeps room for what somebody waits for', () => {
  expect([1, 2, 3, 4, 5, 6, 7].map((tries) => wasm.mail_retry(0, tries, 5000))).toEqual([1, 5, 30, 120, 360, 720, -1]);
  expect(wasm.mail_retry(0, 3, 30)).toBe(-1);
  expect([1, 2].map((kind) => wasm.mail_retry(kind, 0, 600))).toEqual([60, 60]);
  expect(wasm.mail_retry(1, 0, 59)).toBe(-1);
  const most = (rank: number) => {
    let sent = 0;
    while (wasm.mail_fits(rank, sent, 300)) sent++;
    return sent;
  };
  expect([0, 1, 2].map(most)).toEqual([300, 270, 200]);
});
