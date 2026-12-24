import type { Note } from '@tangwong/protocol';
import { linkify } from './chat-links';

/** A plain https link of a note, drawn as a small card (the page behind it is never fetched). */
export interface NoteLink {
  href: string;
  host: string;
  /** The path after the host, cut to fit one line (empty for the front page). */
  path: string;
}

const LINK_PATH_MAX = 28;
/** At most this many link cards on one note. */
export const NOTE_LINK_CARDS = 2;

/** The https links in `text` (no sign-in parts in the address), first ones first, without repeats. */
export function noteLinks(text: string, max = NOTE_LINK_CARDS): NoteLink[] {
  const out: NoteLink[] = [];
  for (const part of linkify(text)) {
    if (typeof part === 'string' || !part.url.startsWith('https://')) continue;
    let u: URL;
    try {
      u = new URL(part.url);
    } catch {
      continue;
    }
    if (u.protocol !== 'https:' || u.username || u.password || !u.hostname) continue;
    if (out.some((l) => l.href === u.href)) continue;
    const full = `${u.pathname === '/' ? '' : u.pathname}${u.search}`;
    out.push({
      href: u.href,
      host: u.hostname.replace(/^www\./, ''),
      path: full.length > LINK_PATH_MAX ? `${full.slice(0, LINK_PATH_MAX - 1)}…` : full,
    });
    if (out.length >= max) break;
  }
  return out;
}

/** A line of a list: "- " or "• " at the start. */
const BULLET = /^(?:[-•]) /;

export type NoteBlock = { kind: 'text'; text: string } | { kind: 'list'; items: string[] };

/** The text as blocks: runs of lines starting with "- " or "• " become a list, everything else stays text. */
export function noteBlocks(text: string): NoteBlock[] {
  const out: NoteBlock[] = [];
  let plain: string[] = [];
  const flush = () => {
    if (plain.length) out.push({ kind: 'text', text: plain.join('\n') });
    plain = [];
  };
  for (const line of text.split('\n')) {
    if (BULLET.test(line)) {
      flush();
      const last = out.at(-1);
      const item = line.replace(BULLET, '');
      if (last?.kind === 'list') last.items.push(item);
      else out.push({ kind: 'list', items: [item] });
    } else plain.push(line);
  }
  flush();
  return out;
}

/** Add "• " to the start of every line the caret/selection touches (or remove it when all have it). Returns the new text and selection. */
export function toggleBullets(text: string, start: number, end: number): { text: string; start: number; end: number } {
  const from = text.lastIndexOf('\n', Math.max(0, start) - 1) + 1;
  const nl = text.indexOf('\n', end);
  const to = nl < 0 ? text.length : nl;
  const lines = text.slice(from, to).split('\n');
  const allBullets = lines.every((l) => /^• /.test(l));
  const next = lines.map((l) => (allBullets ? l.replace(/^• /, '') : /^• /.test(l) ? l : `• ${l.replace(BULLET, '')}`));
  const body = next.join('\n');
  const delta = body.length - (to - from);
  return {
    text: text.slice(0, from) + body + text.slice(to),
    start: Math.max(from, start + (next[0]!.length - lines[0]!.length)),
    end: end + delta,
  };
}

export type NoteFilter = 'all' | 'pinned' | 'pics' | 'links' | 'mine';
export const NOTE_FILTERS: [NoteFilter, string][] = [
  ['all', 'ทั้งหมด'],
  ['pinned', 'ปักหมุด'],
  ['pics', 'มีรูป'],
  ['links', 'มีลิงก์'],
  ['mine', 'ของฉัน'],
];

export function noteMatches(n: Note, filter: NoteFilter, uid: string): boolean {
  switch (filter) {
    case 'pinned':
      return !!n.pinned;
    case 'pics':
      return !!n.pics?.length;
    case 'links':
      return noteLinks(n.text, 1).length > 0;
    case 'mine':
      return n.uid === uid;
    default:
      return true;
  }
}

/** Pinned notes first, each group with the newest first. */
export const sortNotes = (notes: readonly Note[]): Note[] =>
  [...notes].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.id - a.id);
