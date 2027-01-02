/**
 * The manual in the app (src/ui/Manual.tsx) is built from docs/guide. Each file is a category, and every heading followed
 * by the template list (เข้าจาก / ทำอะไรได้ / ใครใช้ได้ / ข้อจำกัด) is a card. The Thai and English files are paired by the
 * order of their cards, and a card's id, `<file>#<slug of the English heading>`, is what `guide` in updates.json names.
 *
 * Text becomes a string or [kind, children, target]: b bold, c code, a a link inside the manual, x a web link.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const folder = () => path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../docs/guide');
/** Categories in the order the manual lists them: file, id, icon. */
export const CATEGORIES = [
  ['README', 'start', 'compass'],
  ['talk-and-chat', 'talk-and-chat', 'chat'],
  ['meetings', 'meetings', 'meet'],
  ['house', 'house', 'house'],
  ['house-owner', 'house-owner', 'gear'],
  ['calendar', 'calendar', 'calendar'],
  ['task-boards', 'task-boards', 'kanban'],
  ['team-space', 'team-space', 'friends'],
  ['play', 'play', 'cards'],
  ['apps', 'apps', 'download'],
];
const LABELS = {
  th: { เข้าจาก: 'from', ทำอะไรได้: 'does', ใครใช้ได้: 'who', ข้อจำกัด: 'limits' },
  en: { 'Open from': 'from', 'What it does': 'does', 'Who can use it': 'who', Limits: 'limits' },
};
const INLINE = /\*\*(.+?)\*\*|`([^`]+)`|\[((?:\[[^\]]*\]|[^[\]])*)\]\(([^()\s]+)\)|<(https:\/\/[^>\s]+)>/;

/** The slug GitHub gives a heading, which links between the guides use. */
export const headingSlug = (title) =>
  title
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '')
    .trim()
    .replace(/\s/g, '-');

/** The stable part of a card's id, from its English heading: Thai names in it are left out. */
export const anchorSlug = (title) =>
  title
    .toLowerCase()
    .replace(/\([^)]*[ก-๛][^)]*\)/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/** `link` turns a markdown target into ['a', id], ['x', url] or null (shown as plain text). */
export function inline(text, link = () => null) {
  const out = [];
  let rest = text;
  while (rest) {
    const m = INLINE.exec(rest);
    if (!m) {
      out.push(rest);
      break;
    }
    if (m.index) out.push(rest.slice(0, m.index));
    const [all, bold, code, label, href, url] = m;
    if (bold !== undefined) out.push(['b', inline(bold, link)]);
    else if (code !== undefined) out.push(['c', [code]]);
    else {
      const to = link(url ?? href);
      const children = url ? [url] : inline(label, link);
      if (to) out.push([to[0], children, to[1]]);
      else out.push(...children);
    }
    rest = rest.slice(m.index + all.length);
  }
  return out;
}

export const plain = (parts) => parts.map((p) => (typeof p === 'string' ? p : plain(p[1]))).join('');

/** One file: its title, every heading, and for those with a template list the raw text of each block. */
export function parseGuide(markdown, lang) {
  const labels = LABELS[lang];
  let title = '';
  let fenced = false;
  let block = null;
  const headings = [];
  for (const line of markdown.split(/\r?\n/)) {
    if (line.startsWith('```')) fenced = !fenced;
    if (fenced) continue;
    const head = /^(#{1,4}) +(.+?)\s*$/.exec(line);
    if (head) {
      block = null;
      if (head[1] === '#') title = plain(inline(head[2]));
      else headings.push({ title: plain(inline(head[2])), blocks: {}, open: true });
      continue;
    }
    const now = headings.at(-1);
    if (!now?.open) continue;
    const item = /^- \*\*([^*]+?):\*\* +(.*)$/.exec(line);
    if (item && Object.hasOwn(labels, item[1])) {
      block = labels[item[1]];
      now.blocks[block] = item[2].trim();
    } else if (block && /^ {2,}\S/.test(line)) now.blocks[block] += ` ${line.trim()}`;
    // the first other text after the list closes the template of this heading
    else if (Object.keys(now.blocks).length && line.trim()) now.open = false;
    else block = null;
  }
  return { title, headings };
}

const isCard = (h) => 'from' in h.blocks;
const named = (file, lang) => `${file}${lang === 'en' ? '.en' : ''}.md`;

/** Both languages of the manual. `files` maps a file name such as "play.en.md" to its text. */
export function buildGuide(files = readGuides()) {
  const docs = CATEGORIES.map(([file, id, icon]) => {
    const parsed = { th: parseGuide(files[named(file, 'th')], 'th'), en: parseGuide(files[named(file, 'en')], 'en') };
    const cards = { th: parsed.th.headings.filter(isCard), en: parsed.en.headings.filter(isCard) };
    if (cards.th.length !== cards.en.length)
      throw Error(`${file}: ${cards.th.length} Thai cards and ${cards.en.length} English ones`);
    const used = new Map();
    const ids = cards.en.map((h) => {
      const slug = anchorSlug(h.title);
      const n = used.get(slug) ?? 0;
      used.set(slug, n + 1);
      return `${id}#${n ? `${slug}-${n}` : slug}`;
    });
    return { file, id, icon, parsed, cards, ids };
  });

  // where a link of a guide leads: its own card, the next one under that heading, or the category
  const targets = new Map();
  for (const doc of docs)
    for (const lang of ['th', 'en']) {
      const name = named(doc.file, lang);
      targets.set(name, doc.id);
      let next = 0;
      for (const h of doc.parsed[lang].headings) {
        targets.set(`${name}#${headingSlug(h.title)}`, doc.ids[next] ?? doc.id);
        if (isCard(h)) next++;
      }
    }

  const out = {};
  for (const lang of ['th', 'en'])
    out[lang] = docs.map((doc) => {
      const link = (href) => {
        if (/^https:\/\//.test(href)) return ['x', href];
        const key = href.startsWith('#') ? named(doc.file, lang) + href : href;
        const to = targets.get(key) ?? targets.get(key.split('#')[0]);
        return to ? ['a', to] : null;
      };
      return {
        id: doc.id,
        icon: doc.icon,
        title: doc.parsed[lang].title,
        items: doc.cards[lang].map((h, i) => ({
          id: doc.ids[i],
          title: h.title,
          ...Object.fromEntries(Object.entries(h.blocks).map(([k, text]) => [k, inline(text, link)])),
        })),
      };
    });
  return out;
}

export function readGuides(dir = folder()) {
  return Object.fromEntries(
    fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.md'))
      .map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]),
  );
}

/** Every card id, for the check of updates.json. */
export const anchors = (guide = buildGuide()) => new Set(guide.th.flatMap((c) => c.items.map((i) => i.id)));

/** `virtual:guide-th` and `virtual:guide-en`: one module each, so a reader fetches one language. */
export function guideData() {
  return {
    name: 'tangwong-guide',
    resolveId: (id) => (/^virtual:guide-(th|en)$/.test(id) ? `\0${id}` : undefined),
    load(id) {
      const lang = /^\0virtual:guide-(th|en)$/.exec(id)?.[1];
      if (!lang) return;
      const files = readGuides();
      for (const f of Object.keys(files)) this.addWatchFile(path.join(folder(), f));
      return `export default JSON.parse(${JSON.stringify(JSON.stringify(buildGuide(files)[lang]))})`;
    },
  };
}
