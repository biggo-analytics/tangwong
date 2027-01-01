import { expect, it } from 'vitest';
// @ts-expect-error plain ESM helper without types
import { anchorSlug, anchors, buildGuide, headingSlug, inline, parseGuide, plain } from '../scripts/guide.mjs';
// @ts-expect-error plain ESM helper without types
import { guideNotes } from '../scripts/updates-pages.mjs';
import { HELP, isFresh } from '../src/lib/manual';

const thai = `# คู่มือ

## แชท

- **เข้าจาก:** **อื่น ๆ → แชท**
- **ทำอะไรได้:** คุยกัน ดู[ห้องแชท](#ห้องแชท)
  และบรรทัดที่สอง
- **ใครใช้ได้:** ทุกคน
- **ข้อจำกัด:** ข้อความยาวไม่เกิน \`500\`

1. กด **แชท**

- **เข้าจาก:** ไม่ใช่ของหัวข้อนี้

## ตารางสรุป

| ก | ข |

\`\`\`
## ไม่ใช่หัวข้อ
- **เข้าจาก:** ไม่นับ
\`\`\`
`;

it('reads the template list under a heading, and only that list', () => {
  const { title, headings } = parseGuide(thai, 'th');
  expect(title).toBe('คู่มือ');
  expect(headings.map((h: { title: string }) => h.title)).toEqual(['แชท', 'ตารางสรุป']);
  expect(headings[0].blocks).toEqual({
    from: '**อื่น ๆ → แชท**',
    does: 'คุยกัน ดู[ห้องแชท](#ห้องแชท) และบรรทัดที่สอง',
    who: 'ทุกคน',
    limits: 'ข้อความยาวไม่เกิน `500`',
  });
  expect(headings[1].blocks).toEqual({});
  const en = parseGuide('# Guide\n\n## Chat\n\n- **Open from:** The bar\n- **Who can use it:** Everyone\n', 'en');
  expect(en.headings[0].blocks).toEqual({ from: 'The bar', who: 'Everyone' });
});

it('turns inline markdown into parts, and keeps everything else as plain text', () => {
  const link = (href: string) =>
    href.startsWith('#') ? ['a', 'talk#chat'] : href.startsWith('https') ? ['x', href] : null;
  expect(inline('a **b [c](#d)** `e` <https://example.org> [f](../g.md) <img src=x>', link)).toEqual([
    'a ',
    ['b', ['b ', ['a', ['c'], 'talk#chat']]],
    ' ',
    ['c', ['e']],
    ' ',
    ['x', ['https://example.org'], 'https://example.org'],
    ' ',
    'f',
    ' <img src=x>',
  ]);
  expect(plain(inline('**a** [b](c.md)'))).toBe('a b');
});

it('makes ids from English headings without their Thai names', () => {
  expect(anchorSlug('Break reminder (เตือนพักสายตา)')).toBe('break-reminder');
  expect(anchorSlug('สีไหนเอ่ย (colour clue)')).toBe('colour-clue');
  expect(anchorSlug('Theme, day and night')).toBe('theme-day-and-night');
  expect(headingSlug('การ์ดจาก GitHub')).toBe('การ์ดจาก-github');
});

it('builds both languages from docs/guide with the same cards, and every link and "?" leads to one', () => {
  const guide = buildGuide();
  const ids = anchors(guide);
  const ofCards = (lang: 'th' | 'en') =>
    guide[lang].flatMap((c: { items: { id: string }[] }) => c.items.map((i) => i.id));
  expect(ofCards('en')).toEqual(ofCards('th'));
  expect(ids.size).toBe(ofCards('th').length);
  for (const at of Object.values(HELP)) expect(ids, at).toContain(at);
  expect(ids).toContain('start#the-manual-in-the-app');
  const categories = new Set(guide.th.map((c: { id: string }) => c.id));
  const targets = [...JSON.stringify(guide).matchAll(/\["a",.*?\],"([^"]+)"\]/g)].map((m) => m[1]!);
  expect(targets.length).toBeGreaterThan(5);
  for (const to of targets) expect(ids.has(to) || categories.has(to), to).toBe(true);
});

it('stops when the Thai and English guides have another number of cards', () => {
  const files = Object.fromEntries(
    [
      'README',
      'talk-and-chat',
      'meetings',
      'house',
      'house-owner',
      'calendar',
      'task-boards',
      'team-space',
      'play',
      'apps',
    ]
      .flatMap((name) => [`${name}.md`, `${name}.en.md`])
      .map((name) => [name, '# x\n']),
  );
  expect(() => buildGuide(files)).not.toThrow();
  expect(() => buildGuide({ ...files, 'play.md': '# x\n\n## y\n\n- **เข้าจาก:** z\n' })).toThrow(/play: 1 Thai/);
});

it('keeps a label for 14 Bangkok days from the day an update came out', () => {
  const at = (iso: string) => Date.parse(iso);
  expect(isFresh(null)).toBe(false);
  expect(isFresh('2027-01-01', at('2026-12-31T17:00:00Z'))).toBe(true);
  expect(isFresh('2027-01-01', at('2027-01-14T16:59:00Z'))).toBe(true);
  expect(isFresh('2027-01-01', at('2027-01-14T17:00:00Z'))).toBe(false);
  expect(isFresh('2027-01-02', at('2027-01-01T00:00:00Z'))).toBe(false);
});

it('publishes for the manual only the entries that name a card', () => {
  const note = { id: 'a', day: null, kind: 'new', th: ['ก', 'ข'], en: ['a', 'b'] };
  expect(
    guideNotes([
      note,
      { ...note, id: 'b', guide: 'play#start-a-game' },
      { ...note, id: 'c', kind: 'fixed', guide: 'play#start-a-game' },
    ]),
  ).toEqual([{ id: 'b', day: null, kind: 'new', guide: 'play#start-a-game', th: 'ก', en: 'a' }]);
});
