/*
 * The small Markdown the task editor writes and shows: headings, bullet and numbered lists, quotes, code, bold,
 * italic, strike, links, a picture of the card's own files and @mentions. Pure functions, so they are unit-tested;
 * the screen turns the result into elements (never into HTML).
 */
import { linkWords, safeUrl } from '../../lib/markdown';

export type Inline =
  | { k: 'text'; t: string }
  | { k: 'b' | 'i' | 's'; c: Inline[] }
  | { k: 'code'; t: string }
  | { k: 'a'; href: string; c: Inline[] }
  | { k: 'img'; id: string; alt: string }
  | { k: 'mention'; t: string };

export type Block =
  | { k: 'h'; n: 1 | 2 | 3; c: Inline[] }
  | { k: 'p'; lines: Inline[][] }
  | { k: 'ul' | 'ol'; items: Inline[][] }
  | { k: 'quote'; lines: Inline[][] }
  | { k: 'code'; t: string };

/** A picture the description names by the id of one of the card's files. */
export const FILE_TOKEN = /^tkfile:([a-z0-9_-]{8,64})$/;
export const fileToken = (id: string, alt = '') => `![${alt.replace(/[[\]\n]/g, '')}](tkfile:${id})`;

const RULES: [RegExp, (m: RegExpExecArray) => Inline][] = [];
const add = (re: RegExp, make: (m: RegExpExecArray) => Inline) => RULES.push([re, make]);
add(/^`([^`\n]+)`/, (m) => ({ k: 'code', t: m[1] as string }));
add(/^\*\*([^*\n]+)\*\*/, (m) => ({ k: 'b', c: inlines(m[1] as string) }));
add(/^~~([^~\n]+)~~/, (m) => ({ k: 's', c: inlines(m[1] as string) }));
add(/^\*([^*\n]+)\*/, (m) => ({ k: 'i', c: inlines(m[1] as string) }));
add(/^!\[([^\]\n]*)\]\(([^)\s]+)\)/, (m) => {
  const id = FILE_TOKEN.exec(m[2] as string)?.[1];
  return id ? { k: 'img', id, alt: m[1] as string } : { k: 'text', t: m[0] };
});
add(/^\[([^\]\n]+)\]\(([^)\s]+)\)/, (m) => {
  const words = m[1] as string;
  const href = safeUrl(m[2] as string);
  if (!href) return { k: 'text', t: m[0] };
  return { k: 'a', href, c: linkWords(words, href) === words ? inlines(words) : [{ k: 'text', t: href }] };
});
add(/^@\S+/, (m) => ({ k: 'mention', t: m[0] }));

/** One line of text into pieces; what is not Markdown stays text. */
export function inlines(s: string): Inline[] {
  const out: Inline[] = [];
  let text = '';
  const flush = () => {
    if (text) out.push({ k: 'text', t: text });
    text = '';
  };
  for (let i = 0; i < s.length; ) {
    const rest = s.slice(i);
    let hit: [Inline, number] | null = null;
    if ('`*~![@'.includes(rest[0] as string))
      for (const [re, make] of RULES) {
        const m = re.exec(rest);
        if (m) {
          hit = [make(m), m[0].length];
          break;
        }
      }
    if (hit) {
      flush();
      out.push(hit[0]);
      i += hit[1];
    } else {
      text += rest[0];
      i += 1;
    }
  }
  flush();
  return out;
}

export function parseMd(src: string): Block[] {
  const out: Block[] = [];
  const lines = src.replace(/\r/g, '').split('\n');
  const para = (k: 'p' | 'quote', line: string) => {
    const last = out[out.length - 1];
    if (last && last.k === k) last.lines.push(inlines(line));
    else out.push({ k, lines: [inlines(line)] });
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] as string;
    if (/^```/.test(line)) {
      const body: string[] = [];
      for (i++; i < lines.length && !/^```/.test(lines[i] as string); i++) body.push(lines[i] as string);
      out.push({ k: 'code', t: body.join('\n') });
      continue;
    }
    const h = /^(#{1,3}) +(.*)$/.exec(line);
    const li = /^(?:[-*]|\d+\.) +(.*)$/.exec(line);
    const q = /^> ?(.*)$/.exec(line);
    if (h) out.push({ k: 'h', n: (h[1] as string).length as 1 | 2 | 3, c: inlines(h[2] as string) });
    else if (li) {
      const k = /^\d/.test(line) ? 'ol' : 'ul';
      const last = out[out.length - 1];
      if (last && last.k === k) last.items.push(inlines(li[1] as string));
      else out.push({ k, items: [inlines(li[1] as string)] });
    } else if (q) para('quote', q[1] as string);
    else if (line.trim()) para('p', line);
    else out.push({ k: 'p', lines: [] }); // a blank line ends the paragraph
  }
  return out.filter((b) => !(b.k === 'p' && b.lines.length === 0));
}

/** Every file id the text shows as a picture. */
export const pictureIds = (src: string): string[] =>
  [...src.matchAll(/!\[[^\]\n]*\]\(tkfile:([a-z0-9_-]{8,64})\)/g)].map((m) => m[1] as string);

/* ── editing a textarea's text: each returns the new text and the selection to put back ───────────────────────── */

export type Edit = { text: string; from: number; to: number };

/** Wrap the selection (or an empty pair around the caret); wrapping what is already wrapped takes it off. */
export function wrap(text: string, from: number, to: number, left: string, right = left): Edit {
  const sel = text.slice(from, to);
  if (sel.startsWith(left) && sel.endsWith(right) && sel.length >= left.length + right.length)
    return {
      text: text.slice(0, from) + sel.slice(left.length, sel.length - right.length) + text.slice(to),
      from,
      to: to - left.length - right.length,
    };
  if (text.slice(from - left.length, from) === left && text.slice(to, to + right.length) === right)
    return {
      text: text.slice(0, from - left.length) + sel + text.slice(to + right.length),
      from: from - left.length,
      to: to - left.length,
    };
  return {
    text: text.slice(0, from) + left + sel + right + text.slice(to),
    from: from + left.length,
    to: to + left.length,
  };
}

const lineStart = (text: string, at: number) => text.lastIndexOf('\n', at - 1) + 1;

/** Change the start of every line the selection touches. */
export function lines(text: string, from: number, to: number, fn: (line: string, i: number) => string): Edit {
  const a = lineStart(text, from);
  const e = text.indexOf('\n', Math.max(to, a));
  const b = e < 0 ? text.length : e;
  const next = text
    .slice(a, b)
    .split('\n')
    .map((l, i) => fn(l, i))
    .join('\n');
  return { text: text.slice(0, a) + next + text.slice(b), from: a, to: a + next.length };
}

const MARK = /^(?:#{1,3} +|> ?|[-*] +|\d+\. +)/;
/** Make the lines a heading of level `n` (0 = normal text). */
export const heading = (text: string, from: number, to: number, n: 0 | 1 | 2 | 3) =>
  lines(text, from, to, (l) => (n ? `${'#'.repeat(n)} ` : '') + l.replace(MARK, ''));
/** Make the lines a list; the same kind again takes the list off. */
export const list = (text: string, from: number, to: number, kind: 'ul' | 'ol') => {
  const isKind = (l: string) => (kind === 'ul' ? /^[-*] +/.test(l) : /^\d+\. +/.test(l));
  const a = lineStart(text, from);
  const all = text
    .slice(a, to)
    .split('\n')
    .every((l) => isKind(l));
  return lines(text, from, to, (l, i) =>
    all ? l.replace(MARK, '') : `${kind === 'ul' ? '- ' : `${i + 1}. `}${l.replace(MARK, '')}`,
  );
};
export const quote = (text: string, from: number, to: number) =>
  lines(text, from, to, (l) => (/^> ?/.test(l) ? l.replace(/^> ?/, '') : `> ${l}`));

/** Put a block of text in a fenced code block. */
export function codeBlock(text: string, from: number, to: number): Edit {
  const sel = text.slice(from, to);
  const before = from > 0 && text[from - 1] !== '\n' ? '\n' : '';
  const ins = `${before}\`\`\`\n${sel}\n\`\`\`\n`;
  return {
    text: text.slice(0, from) + ins + text.slice(to),
    from: from + before.length + 4,
    to: from + before.length + 4 + sel.length,
  };
}

/** Insert text at the caret (replacing the selection). */
export const insert = (text: string, from: number, to: number, add: string): Edit => ({
  text: text.slice(0, from) + add + text.slice(to),
  from: from + add.length,
  to: from + add.length,
});

/** Take the marks off the selection (bold, italic, strike, code, heading, list, quote) and leave the words. */
export function clear(text: string, from: number, to: number): Edit {
  const edit = lines(text, from, to, (l) =>
    l
      .replace(MARK, '')
      .replace(/\*\*([^*\n]+)\*\*/g, '$1')
      .replace(/~~([^~\n]+)~~/g, '$1')
      .replace(/\*([^*\n]+)\*/g, '$1')
      .replace(/`([^`\n]+)`/g, '$1'),
  );
  return edit;
}
