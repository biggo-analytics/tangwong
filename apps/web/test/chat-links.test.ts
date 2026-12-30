import { describe, expect, it } from 'vitest';
import { forwardText, linkify, msgLink, parseMsgParam } from '../src/lib/chat-links';
import emojis from '../src/ui/emoji-catalog.json';
import { parseEmojiCatalog, pushRecent, searchEmoji } from '../src/ui/emoji-data';

describe('message deep links', () => {
  it('round-trips a room message and a private one (uids in either order)', () => {
    const link = msgLink('https://t.example', 'abc1234567', { ch: 4 }, 77);
    expect(link).toBe('https://t.example/h/abc1234567?m=c4-77');
    expect(parseMsgParam('c4-77', 'u1')).toEqual({ ch: 4, id: 77 });
    expect(parseMsgParam('c0-5', 'u1')).toEqual({ ch: 0, id: 5 });
    expect(parseMsgParam('dA1-B2-9', 'A1')).toEqual({ dm: 'B2', id: 9 });
    expect(parseMsgParam('dA1-B2-9', 'B2')).toEqual({ dm: 'A1', id: 9 });
  });
  it('ignores junk and private links that are not about you', () => {
    expect(parseMsgParam('dA1-B2-9', 'C3')).toBeNull();
    for (const bad of ['', null, 'x', 'c-1', 'c1-', 'c1-1x', 'd-1']) expect(parseMsgParam(bad, 'u')).toBeNull();
  });
});

describe('forwarded text', () => {
  it('quotes and keeps the whole link when the message is long', () => {
    const link = 'https://t.example/h/abc1234567?m=c4-77';
    const t = forwardText('ต้น', 'ก'.repeat(500), link);
    expect(t.length).toBeLessThanOrEqual(300);
    expect(t.endsWith(link)).toBe(true);
    expect(t).toContain('ส่งต่อจาก ต้น');
    expect(forwardText('ต้น', 'สั้น ๆ', link)).toBe(`↪ ส่งต่อจาก ต้น: “สั้น ๆ” ${link}`);
  });
});

describe('links in text', () => {
  it('finds http links and leaves trailing punctuation out', () => {
    expect(linkify('ดู https://a.b/c?m=1-2, แล้ว')).toEqual(['ดู ', { url: 'https://a.b/c?m=1-2' }, ', แล้ว']);
    expect(linkify('ไม่มีลิงก์')).toEqual(['ไม่มีลิงก์']);
    expect(linkify('ดู https://bank.example@a.b/c และ https://a.b')).toEqual([
      'ดู https://bank.example@a.b/c และ ',
      { url: 'https://a.b' },
    ]);
  });
});

describe('emoji search and recents', () => {
  it('finds by English and Thai words', () => {
    const catalog = parseEmojiCatalog(emojis);
    expect(catalog.map((c) => c.items.length)).toEqual([30, 61, 31, 28, 46, 51, 47, 36]);
    expect(searchEmoji(catalog, 'MANGO มะม่วง')).toEqual(['🥭']);
    expect(searchEmoji(catalog, 'ขอบคุณ', 1)).toEqual(['🙏']);
    expect(searchEmoji(catalog, 'mango')).toContain('🥭');
    expect(searchEmoji(catalog, 'มะม่วง')).toContain('🥭');
    expect(searchEmoji(catalog, 'ขอบคุณ')).toContain('🙏');
    expect(searchEmoji(catalog, '')).toEqual([]);
    expect(searchEmoji(catalog, 'zzzzqq')).toEqual([]);
  });
  it('keeps recents newest first without repeats', () => {
    expect(pushRecent(['a', 'b', 'c'], 'b')).toEqual(['b', 'a', 'c']);
    expect(
      pushRecent(
        Array.from({ length: 24 }, (_, i) => String(i)),
        'x',
      ),
    ).toHaveLength(24);
  });
});
