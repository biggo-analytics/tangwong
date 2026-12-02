import { HAIRS, type Look, SHIRTS, SKINS } from '@tangwong/protocol';
import * as A from '../art/art.js';
import { lzUrls } from '../art/chars';

export const pidOf = (uid: string) => `u:${uid}`;

/** Make sure a member's sprite exists with their current name and look; returns the sprite id. */
export function ensurePerson(uid: string, name: string, look: Look): string {
  const pid = pidOf(uid);
  A.setPerson(pid, name, {
    skin: SKINS[look.skin] ?? SKINS[0],
    hair: HAIRS[look.hair] ?? HAIRS[0],
    style: look.style,
    shirt: SHIRTS[look.shirt] ?? SHIRTS[0],
    pattern: look.pattern,
  });
  // layered look: chibi until its parts load (or forever if the files are missing)
  A.setPersonLz(pid, look.lz ? lzUrls(look.lz) : null);
  return pid;
}

/** Bots at tables use the house's own characters. */
export const BOT_PIDS: Record<string, string> = { easy: 'dang', bold: 'moo', hard: 'jam' };

export function portraitOf(pid: string): HTMLCanvasElement {
  return A.portrait(pid);
}
