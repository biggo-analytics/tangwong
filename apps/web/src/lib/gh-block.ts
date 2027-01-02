import { dayKey } from './day-label';

interface Line {
  id: number;
  at: number;
  gh?: { repo: string };
}

/**
 * Cards updated before the server kept their first time carry the time of the update while keeping their place, so the
 * days went back and forth. Messages stand in the order they came: such a card came no later than any message after it.
 * `moved` marks a card drawn with that borrowed time, and `was` is the time of its update.
 */
export function inOrder<T extends Line>(lines: readonly T[]): (T & { moved?: boolean; was?: number })[] {
  const out: (T & { moved?: boolean; was?: number })[] = [...lines];
  let bound = Number.POSITIVE_INFINITY;
  for (let i = out.length - 1; i >= 0; i--) {
    const l = out[i]!;
    if (l.gh && l.at > bound) out[i] = { ...l, at: bound, moved: true, was: l.at };
    else bound = Math.min(bound, l.at);
  }
  return out;
}

/**
 * GitHub news from one repository that follows the news before it in a chat room joins that block. A block ends when
 * somebody writes in between, when the repository changes, on a new day, and at the line "not read yet".
 */
export function joinsBlock(lines: readonly Line[], i: number, dividerId = 0): boolean {
  const a = lines[i];
  const b = lines[i - 1];
  if (!a?.gh || !b?.gh || a.gh.repo !== b.gh.repo || dayKey(a.at) !== dayKey(b.at)) return false;
  return !(dividerId > 0 && a.id >= dividerId && b.id < dividerId);
}

/** The lines of the block that starts at `i`. */
export function blockFrom<T extends Line>(lines: readonly T[], i: number, dividerId = 0): T[] {
  const out = [lines[i]!];
  for (let j = i + 1; j < lines.length && joinsBlock(lines, j, dividerId); j++) out.push(lines[j]!);
  return out;
}
