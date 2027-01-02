import { dayKey } from './day-label';

interface Line {
  id: number;
  at: number;
  gh?: { repo: string };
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
