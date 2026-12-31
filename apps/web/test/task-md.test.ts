import { describe, expect, it } from 'vitest';
import { clear, codeBlock, heading, inlines, list, parseMd, pictureIds, quote, wrap } from '../src/ui/tasks/md';

describe('task Markdown', () => {
  it('reads blocks: heading, lists, quote, code, paragraphs', () => {
    const b = parseMd('# หัวข้อ\nข้อความ\nบรรทัดสอง\n\n- ก\n- ข\n1. หนึ่ง\n> พูด\n```\ncode **no**\n```');
    expect(b.map((x) => x.k)).toEqual(['h', 'p', 'ul', 'ol', 'quote', 'code']);
    expect(b[1]).toMatchObject({ k: 'p', lines: [[{ k: 'text', t: 'ข้อความ' }], [{ k: 'text', t: 'บรรทัดสอง' }]] });
    expect(b[5]).toEqual({ k: 'code', t: 'code **no**' });
  });

  it('reads inline marks, safe links, file pictures and mentions; anything else stays text', () => {
    expect(inlines('**หนา** *เอียง* ~~ขีด~~ `โค้ด` @ต้น')).toEqual([
      { k: 'b', c: [{ k: 'text', t: 'หนา' }] },
      { k: 'text', t: ' ' },
      { k: 'i', c: [{ k: 'text', t: 'เอียง' }] },
      { k: 'text', t: ' ' },
      { k: 's', c: [{ k: 'text', t: 'ขีด' }] },
      { k: 'text', t: ' ' },
      { k: 'code', t: 'โค้ด' },
      { k: 'text', t: ' ' },
      { k: 'mention', t: '@ต้น' },
    ]);
    expect(inlines('[x](https://a.b/c)')[0]).toMatchObject({ k: 'a', href: 'https://a.b/c' });
    expect(inlines('[x](javascript:alert(1))').some((p) => p.k === 'a')).toBe(false);
    // words that name another site than the one it opens do not hide the address
    expect(inlines('[**คู่มือ**](https://a.b/c)')[0]).toMatchObject({ c: [{ k: 'b' }] });
    expect(inlines('[bank.co.th](https://a.b/c)')[0]).toEqual({
      k: 'a',
      href: 'https://a.b/c',
      c: [{ k: 'text', t: 'https://a.b/c' }],
    });
    expect(inlines('[x](https://bank.co.th@a.b/c)').some((p) => p.k === 'a')).toBe(false);
    expect(inlines('![รูป](tkfile:tabcdefgh12)')[0]).toEqual({ k: 'img', id: 'tabcdefgh12', alt: 'รูป' });
    expect(inlines('![x](https://evil/x.png)')[0]).toEqual({ k: 'text', t: '![x](https://evil/x.png)' });
    expect(pictureIds('a ![](tkfile:tabcdefgh12) b ![](tkfile:tzzzzzzzz99)')).toEqual(['tabcdefgh12', 'tzzzzzzzz99']);
  });

  it('wraps and unwraps the selection', () => {
    expect(wrap('ab cd', 3, 5, '**')).toEqual({ text: 'ab **cd**', from: 5, to: 7 });
    expect(wrap('ab **cd**', 5, 7, '**')).toEqual({ text: 'ab cd', from: 3, to: 5 });
    expect(wrap('ab', 1, 1, '`')).toEqual({ text: 'a``b', from: 2, to: 2 });
  });

  it('makes headings, lists and quotes on the lines touched', () => {
    expect(heading('ก\nข', 0, 1, 2).text).toBe('## ก\nข');
    expect(heading('## ก', 0, 0, 0).text).toBe('ก');
    expect(list('ก\nข', 0, 3, 'ul').text).toBe('- ก\n- ข');
    expect(list('- ก\n- ข', 0, 7, 'ul').text).toBe('ก\nข');
    expect(list('ก\nข', 0, 3, 'ol').text).toBe('1. ก\n2. ข');
    expect(quote('ก', 0, 1).text).toBe('> ก');
    expect(codeBlock('x', 0, 1).text).toBe('```\nx\n```\n');
    expect(clear('# **ก** ~~ข~~ `ค`', 0, 14).text).toBe('ก ข ค');
  });
});
