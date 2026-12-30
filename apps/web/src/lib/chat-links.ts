import { safeUrl } from './markdown';

/** Deep links to a chat message, and the text of a forwarded copy. */

export type MsgPlace = { ch: number; dm?: undefined } | { dm: string; ch?: undefined };

/** The `?m=` value: c<room>-<id> for the house chat (room 0) and rooms, d<uidA>-<uidB>-<id> for a private chat (uids sorted). */
export function msgParam(place: { ch: number } | { dm: [string, string] }, id: number): string {
  return 'dm' in place ? `d${[...place.dm].sort().join('-')}-${id}` : `c${place.ch}-${id}`;
}

/** Read a `?m=` value as someone: where it is and which message. A private link that is not about `self` gives null. */
export function parseMsgParam(s: string | null | undefined, self: string): ({ id: number } & MsgPlace) | null {
  if (!s) return null;
  const room = /^c(\d{1,9})-(\d{1,12})$/.exec(s);
  if (room) return { ch: Number(room[1]), id: Number(room[2]) };
  const dm = /^d([A-Za-z0-9_]{1,64})-([A-Za-z0-9_]{1,64})-(\d{1,12})$/.exec(s);
  if (dm && (dm[1] === self || dm[2] === self)) return { dm: dm[1] === self ? dm[2]! : dm[1]!, id: Number(dm[3]) };
  return null;
}

export function msgLink(origin: string, house: string, place: { ch: number } | { dm: [string, string] }, id: number) {
  return `${origin}/h/${house}?m=${msgParam(place, id)}`;
}

/** "↪ ส่งต่อจาก ชื่อ: “…ข้อความ…” ลิงก์" cut so the whole thing fits in `max` characters (the link is never cut). */
export function forwardText(from: string, text: string, link: string, max = 300): string {
  const head = `↪ ส่งต่อจาก ${from}: “`;
  const tail = `” ${link}`;
  const room = max - head.length - tail.length;
  const body = text.replace(/\s+/g, ' ').trim();
  const cut = body.length > room ? `${body.slice(0, Math.max(0, room - 1)).trimEnd()}…` : body;
  return `${head}${cut}${tail}`;
}

/** Split text into plain pieces and http(s) links. An address with a name in front of its host stays text (`safeUrl`). */
export function linkify(text: string): (string | { url: string })[] {
  const out: (string | { url: string })[] = [];
  let last = 0;
  for (const m of text.matchAll(/https?:\/\/[^\s<>"“”]+/g)) {
    const url = m[0].replace(/[).,!?]+$/, '');
    if (!safeUrl(url)) continue;
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push({ url });
    last = m.index + url.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
