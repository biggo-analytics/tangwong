import { describe, expect, it } from 'vitest';
import {
  type Block,
  type Inline,
  mentionLabel,
  mentionsIn,
  mentionsMe,
  parseInline,
  parseMarkdown,
  plain,
  safeUrl,
  setMentionNames,
  setMentionRoles,
} from '../src/lib/markdown';

const types = (l: Inline[]) => l.map((x) => x.t);

describe('inline markdown', () => {
  it('reads bold, italic, strike and code', () => {
    expect(types(parseInline('a **b** c *d* e _f_ g ~~h~~ i `j`'))).toEqual([
      'text',
      'b',
      'text',
      'i',
      'text',
      'i',
      'text',
      's',
      'text',
      'code',
    ]);
    expect(parseInline('**ตัวหนา**')).toEqual([{ t: 'b', c: [{ t: 'text', v: 'ตัวหนา' }] }]);
    expect(parseInline('`a *b* c`')).toEqual([{ t: 'code', v: 'a *b* c' }]);
  });
  it('nests formats and leaves lone markers as text', () => {
    expect(parseInline('**a *b* c**')).toEqual([
      {
        t: 'b',
        c: [
          { t: 'text', v: 'a ' },
          { t: 'i', c: [{ t: 'text', v: 'b' }] },
          { t: 'text', v: ' c' },
        ],
      },
    ]);
    expect(parseInline('2 * 3 * 4 and snake_case_word')).toEqual([{ t: 'text', v: '2 * 3 * 4 and snake_case_word' }]);
    expect(parseInline('**ไม่ปิด')).toEqual([{ t: 'text', v: '**ไม่ปิด' }]);
  });
  it('makes links only from http(s) addresses', () => {
    expect(parseInline('[ลิงก์](https://example.com/a?b=1)')).toEqual([
      { t: 'a', href: 'https://example.com/a?b=1', c: [{ t: 'text', v: 'ลิงก์' }] },
    ]);
    expect(parseInline('ดู https://example.com/x, ด้วย')).toEqual([
      { t: 'text', v: 'ดู ' },
      { t: 'a', href: 'https://example.com/x', c: [{ t: 'text', v: 'https://example.com/x' }] },
      { t: 'text', v: ', ด้วย' },
    ]);
    expect(safeUrl('javascript:alert(1)')).toBeNull();
    expect(safeUrl('data:text/html,<script>1</script>')).toBeNull();
    expect(safeUrl('ftp://x.y')).toBeNull();
    expect(safeUrl('HTTPS://EXAMPLE.com')).toBe('https://example.com/');
  });
  it('reads mention tokens', () => {
    expect(parseInline('สวัสดี <@u123> ครับ')).toEqual([
      { t: 'text', v: 'สวัสดี ' },
      { t: 'mention', uid: 'u123' },
      { t: 'text', v: ' ครับ' },
    ]);
    expect(mentionsIn('<@a1> และ <@b2> และ <@a1>')).toEqual(['a1', 'b2']);
  });
});

describe('markdown blocks', () => {
  it('reads paragraphs with line breaks, quotes, lists and code blocks', () => {
    const b = parseMarkdown(
      'บรรทัดหนึ่ง\nบรรทัดสอง\n\n> คำพูด\n> ต่อ\n\n- ก\n- ข\n\n1. หนึ่ง\n2) สอง\n\n```js\nconst a = 1 < 2;\n```\nจบ',
    );
    expect(b.map((x) => x.t)).toEqual(['p', 'quote', 'ul', 'ol', 'pre', 'p']);
    expect((b[0] as Extract<Block, { t: 'p' }>).c.map((x) => x.t)).toEqual(['text', 'br', 'text']);
    expect((b[2] as { items: unknown[] }).items).toHaveLength(2);
    expect(b[4]).toEqual({ t: 'pre', v: 'const a = 1 < 2;' });
  });
  it('does not format inside a code block and survives an unclosed one', () => {
    expect(parseMarkdown('```\n**x** [a](https://b.c)\n```')[0]).toEqual({ t: 'pre', v: '**x** [a](https://b.c)' });
    expect(parseMarkdown('```\nไม่ปิด')[0]).toEqual({ t: 'pre', v: 'ไม่ปิด' });
  });
});

describe('safety: nothing becomes HTML', () => {
  const all = (blocks: Block[]) => JSON.stringify(blocks);
  it('keeps tags and handlers as plain text', () => {
    const src = '<script>alert(1)</script> <img src=x onerror=alert(1)> **<b>x</b>**';
    const j = all(parseMarkdown(src));
    expect(j).toContain('<script>alert(1)</script>');
    // the only node types are text-bearing ones; there is no raw/html node
    expect(j).not.toMatch(/"t":"(html|raw)"/);
  });
  it('drops dangerous link targets back to text', () => {
    for (const bad of [
      '[x](javascript:alert(1))',
      '[x](JaVaScRiPt:alert(1))',
      '[x](data:text/html;base64,AAAA)',
      '[x](vbscript:msgbox)',
      '[x](//evil.test)',
    ]) {
      const nodes = parseInline(bad);
      expect(
        nodes.some((n) => n.t === 'a'),
        bad,
      ).toBe(false);
    }
    const withQuote = parseInline('[x](https://a.test/"onclick=1)').find((n) => n.t === 'a') as
      | Extract<Inline, { t: 'a' }>
      | undefined;
    // if it is a link at all, the address is a clean URL (the quote is escaped by the URL parser)
    if (withQuote) expect(withQuote.href).not.toContain('"');
  });
  it('shows where a link goes when its words name another site', () => {
    const shown = (src: string) => {
      const a = parseInline(src).find((n) => n.t === 'a') as Extract<Inline, { t: 'a' }>;
      return (a.c[0] as { v: string }).v;
    };
    const evil = 'https://evil.example/login';
    for (const words of [
      'https://accounts.google.com/login',
      'accounts.google.com',
      'เข้าที่ www.scb.co.th',
      'เข้าเว็บkasikornbank.com',
      'https://accounts.google.com@evil.example/x',
      'https://evil.example หรือ https://bank.co.th',
    ])
      expect([words, shown(`[${words}](${evil})`)]).toEqual([words, evil]);
    // plain words, files, mail addresses and the same site stay as they were written
    for (const words of [
      'คู่มือ',
      'รายงาน.pdf',
      'README.md',
      'v1.2.3',
      'me@example.com',
      'evil.example',
      'www.evil.example',
    ])
      expect([words, shown(`[${words}](${evil})`)]).toEqual([words, words]);
    expect(shown('[google.com](https://docs.google.com/a)')).toBe('google.com');
    expect(shown('[https://docs.google.com/a](https://google.com/)')).toBe('https://docs.google.com/a');
    // a name in front of the host is read as the site: not a link at all
    expect(safeUrl('https://accounts.google.com@evil.example/x')).toBeNull();
    expect(parseInline('https://accounts.google.com@evil.example/x')).toEqual([
      { t: 'text', v: 'https://accounts.google.com@evil.example/x' },
    ]);
  });
  it('is not slow on hostile input', () => {
    const t0 = Date.now();
    parseMarkdown(`[${'a.'.repeat(5000)}](https://b.c)\n[${'www.'.repeat(3000)}](https://b.c)`);
    parseMarkdown(`${'*a '.repeat(3000)}\n${'[x]('.repeat(2000)}\n${'`'.repeat(5000)}\n${'_a'.repeat(3000)}`);
    expect(Date.now() - t0).toBeLessThan(2000);
  });
});

describe('plain text for previews', () => {
  it('strips markers, names mentions and joins lines', () => {
    setMentionNames((u) => (u === 'u1' ? 'แพรว' : 'สมาชิก'));
    expect(plain('**หนา** `โค้ด` [ลิงก์](https://a.b) <@u1>\n> คำพูด\n```\nx\n```')).toBe('หนา โค้ด ลิงก์ @แพรว คำพูด x');
  });
});

describe('group mentions', () => {
  it('shows live role names and recognises the groups I belong to', () => {
    let name = 'ทีมครัว';
    setMentionNames((u) => (u === 'u1' ? 'แพรว' : 'สมาชิก'));
    setMentionRoles(
      (id) => (id === 'abc' ? name : undefined),
      () => ['abc'],
    );
    expect(mentionLabel('all', () => '')).toBe('ทุกคน');
    expect(mentionLabel('here', () => '')).toBe('ออนไลน์');
    expect(mentionLabel('r_abc', () => '')).toBe('ทีมครัว');
    expect(mentionLabel('r_zzz', () => '')).toBe('บทบาท');
    expect(mentionLabel('u1', (u) => u)).toBe('u1');
    name = 'ทีมใหม่';
    expect(plain('<@here> <@r_abc> <@u1>')).toBe('@ออนไลน์ @ทีมใหม่ @แพรว');
    expect(mentionsMe('r_abc', 'me')).toBe(true);
    expect(mentionsMe('r_other', 'me')).toBe(false);
    expect(mentionsMe('here', 'me')).toBe(true);
    expect(mentionsMe('all', 'me')).toBe(true);
    expect(mentionsMe('me', 'me')).toBe(true);
    expect(mentionsMe('u2', 'me')).toBe(false);
    expect(mentionsIn('<@here> <@r_abc>')).toEqual(['here', 'r_abc']);
  });
});
