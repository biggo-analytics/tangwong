// Every character is the layered one. People who never picked it (a classic look saved before) get a character
// drawn from their uid, the same on every device and every reload, so all friends see the same new face for them.
import { ACC_COUNT, EYES_COUNT, HAIR_COUNT, type LayeredLook, type Look, OUTFIT_COUNT } from '@tangwong/protocol';

/** FNV-1a: a 32-bit hash of the text. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  // finalizer: ids that differ in their last character must not give look-alike characters
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** mulberry32: a small seeded generator returning numbers in [0, 1). */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Random and seeded characters have a natural skin tone: the first 7 bodies (the pack's last two are pink and lilac). Editing by hand can pick any. */
export const NATURAL_BODIES = 7;

/** A layered character from a generator: any call order gives a valid look. */
export function lzFrom(next: () => number): LayeredLook {
  const r = (n: number) => Math.floor(next() * n);
  return {
    body: r(NATURAL_BODIES),
    eyes: r(EYES_COUNT),
    outfit: r(OUTFIT_COUNT),
    hair: r(HAIR_COUNT),
    acc: next() < 0.6 ? -1 : r(ACC_COUNT),
  };
}

/** The character drawn from a person's id (`salt` > 0 asks for another one: "สุ่มใหม่" on the first-visit dialog). */
export const seededLz = (uid: string, salt = 0): LayeredLook => {
  const next = seeded(hash(salt ? `${uid}#${salt}` : uid));
  for (let i = 0; i < 4; i++) next();
  return lzFrom(next);
};

/** A random character (a new person's first look, the editor's dice). */
export const randomLz = (): LayeredLook => lzFrom(Math.random);

/** The layered look to draw: their own when they have one, else the one their id gives. */
export const lzOf = (look: Look | { lz?: LayeredLook } | undefined | null, uid: string): LayeredLook =>
  (look && 'lz' in look ? look.lz : undefined) ?? seededLz(uid);
