import { MENTION_HERE, roleOfMention } from '@tangwong/protocol';

/**
 * A small, safe Markdown (Slack-like) for chat: **bold**, *italic* / _italic_, ~~strike~~, `code`, ``` code blocks ```,
 * > quotes, - bullets, 1. numbers, [text](https://link), bare links and <@uid> mentions.
 * Nothing here ever produces HTML: the parser returns a tree and the UI turns it into elements, so every character
 * of the message stays text. Links are only http(s).
 */
export type Inline =
  | { t: 'text'; v: string }
  | { t: 'b' | 'i' | 's'; c: Inline[] }
  | { t: 'code'; v: string }
  | { t: 'a'; href: string; c: Inline[] }
  | { t: 'mention'; uid: string }
  | { t: 'br' };

export type Block =
  | { t: 'p'; c: Inline[] }
  | { t: 'quote'; c: Inline[] }
  | { t: 'ul' | 'ol'; items: Inline[][] }
  | { t: 'pre'; v: string };

/**
 * Only http and https links are links, and never one with a name in front of its host: "https://bank.example@other.example"
 * reads as the first and opens the second.
 */
export function safeUrl(url: string): string | null {
  try {
    const u = new URL(url);
    return (u.protocol === 'http:' || u.protocol === 'https:') && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
}

/** The name of a site inside other words: after http(s):// or www., or alone with one of the endings people know. */
const SITE =
  /(?:https?:\/\/|www\.)([\p{L}\p{M}\p{N}.-]+)|(?<![a-z0-9@.-])((?:[a-z0-9-]+\.)+(?:com|net|org|info|biz|dev|app|gov|edu|co|io|me|th))(?![a-z0-9-])/giu;
const bare = (host: string) => host.replace(/^www\./, '').replace(/\.$/, '');

/** What a link with its own words shows: those words, or its address when they name a site it does not open. */
export function linkWords(words: string, href: string): string {
  const host = bare(new URL(href).hostname);
  for (const m of words.matchAll(SITE)) {
    let said: string;
    try {
      said = bare(new URL(`https://${m[1] ?? m[2]}`).hostname);
    } catch {
      continue;
    }
    if (said !== host && !said.endsWith(`.${host}`) && !host.endsWith(`.${said}`)) return href;
  }
  return words;
}

const INLINE =
  /`([^`\n]+)`|\*\*(?=\S)([^\n]*?\S)\*\*|~~(?=\S)([^\n]*?\S)~~|\*(?=[^\s*])([^*\n]*?[^\s*])\*|(?<![\p{L}\p{N}_])_(?=[^\s_])([^_\n]*?[^\s_])_(?![\p{L}\p{N}_])|\[([^\]\n]+)\]\(([^\s)]+)\)|(https?:\/\/[^\s<>"“”]+)|<@([A-Za-z0-9_]{1,64})>/gu;

function withBreaks(text: string): Inline[] {
  const out: Inline[] = [];
  text.split('\n').forEach((line, i) => {
    if (i) out.push({ t: 'br' });
    if (line) out.push({ t: 'text', v: line });
  });
  return out;
}

export function parseInline(src: string, depth = 0): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const m of src.matchAll(INLINE)) {
    const at = m.index;
    if (at > last) out.push(...withBreaks(src.slice(last, at)));
    last = at + m[0].length;
    if (m[1] !== undefined) out.push({ t: 'code', v: m[1] });
    else if (m[2] !== undefined)
      out.push({ t: 'b', c: depth < 3 ? parseInline(m[2], depth + 1) : [{ t: 'text', v: m[2] }] });
    else if (m[3] !== undefined)
      out.push({ t: 's', c: depth < 3 ? parseInline(m[3], depth + 1) : [{ t: 'text', v: m[3] }] });
    else if (m[4] !== undefined || m[5] !== undefined) {
      const inner = (m[4] ?? m[5])!;
      out.push({ t: 'i', c: depth < 3 ? parseInline(inner, depth + 1) : [{ t: 'text', v: inner }] });
    } else if (m[6] !== undefined) {
      const href = safeUrl(m[7]!);
      if (href) out.push({ t: 'a', href, c: [{ t: 'text', v: linkWords(m[6], href) }] });
      else out.push({ t: 'text', v: m[0] });
    } else if (m[8] !== undefined) {
      const url = m[8].replace(/[).,!?]+$/, '');
      const href = safeUrl(url);
      if (href) out.push({ t: 'a', href, c: [{ t: 'text', v: url }] });
      else out.push({ t: 'text', v: url });
      last = at + url.length;
    } else if (m[9] !== undefined) out.push({ t: 'mention', uid: m[9] });
  }
  if (last < src.length) out.push(...withBreaks(src.slice(last)));
  return out;
}

const FENCE = /^\s*```/;
const QUOTE = /^\s*>\s?(.*)$/;
const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBER = /^\s*\d+[.)]\s+(.*)$/;

export function parseMarkdown(src: string): Block[] {
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  const out: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (FENCE.test(line)) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !FENCE.test(lines[i]!)) body.push(lines[i++]!);
      i++; // the closing fence (or the end)
      out.push({ t: 'pre', v: body.join('\n') });
    } else if (QUOTE.test(line)) {
      const body: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i]!)) body.push(QUOTE.exec(lines[i++]!)![1]!);
      out.push({ t: 'quote', c: parseInline(body.join('\n')) });
    } else if (BULLET.test(line) || NUMBER.test(line)) {
      const ordered = NUMBER.test(line);
      const re = ordered ? NUMBER : BULLET;
      const items: Inline[][] = [];
      while (i < lines.length && re.test(lines[i]!)) items.push(parseInline(re.exec(lines[i++]!)![1]!));
      out.push({ t: ordered ? 'ol' : 'ul', items });
    } else if (!line.trim()) {
      i++;
    } else {
      const body: string[] = [];
      while (
        i < lines.length &&
        lines[i]!.trim() &&
        !FENCE.test(lines[i]!) &&
        !QUOTE.test(lines[i]!) &&
        !BULLET.test(lines[i]!) &&
        !NUMBER.test(lines[i]!)
      )
        body.push(lines[i++]!);
      out.push({ t: 'p', c: parseInline(body.join('\n')) });
    }
  }
  return out;
}

/** Names of mentioned people, for previews (set by the chat panel as members are known). */
let names: (uid: string) => string = () => 'สมาชิก';
export function setMentionNames(fn: (uid: string) => string) {
  names = fn;
}

/** Role names for `<@r_ID>` mentions (set by the chat panel, so a renamed role shows its new name at once). */
let roleName: (id: string) => string | undefined = () => undefined;
let heldRoles: () => readonly string[] = () => [];
export function setMentionRoles(name: (id: string) => string | undefined, held: () => readonly string[]) {
  roleName = name;
  heldRoles = held;
}

/** What a mention token shows: "ทุกคน", "ออนไลน์", the role's current name, or the person's name. */
export function mentionLabel(uid: string, person: (uid: string) => string): string {
  if (uid === 'all') return 'ทุกคน';
  if (uid === MENTION_HERE) return 'ออนไลน์';
  const role = roleOfMention(uid);
  return role === undefined ? person(uid) : (roleName(role) ?? 'บทบาท');
}

/** Does this mention token address me: me, everyone, the online, or a role I hold? */
export function mentionsMe(uid: string, self: string): boolean {
  if (uid === self || uid === 'all' || uid === MENTION_HERE) return true;
  const role = roleOfMention(uid);
  return role !== undefined && heldRoles().includes(role);
}

/** The text of a message without the markup: one line, for lists, previews and notifications. */
export function plain(src: string): string {
  return src
    .replace(/<@([A-Za-z0-9_]{1,64})>/g, (_m, uid: string) => `@${mentionLabel(uid, names)}`)
    .replace(/```[^\n]*\n?/g, '')
    .replace(/\[([^\]\n]+)\]\(https?:\/\/[^\s)]+\)/g, '$1')
    .replace(/^\s*>\s?/gm, '')
    .replace(/(\*\*|~~|`)/g, '')
    .replace(/(^|\s)\*([^*\n]+)\*(?=\s|$)/g, '$1$2')
    .replace(/\s*\n\s*/g, ' ')
    .trim();
}

/** The mention tokens in a message. */
export function mentionsIn(src: string): string[] {
  return [...new Set([...src.matchAll(/<@([A-Za-z0-9_]{1,64})>/g)].map((m) => m[1]!))];
}
