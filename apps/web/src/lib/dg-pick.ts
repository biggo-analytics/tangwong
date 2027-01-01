import { DG_CATEGORY_LIST, DG_LEVEL_NAMES, DG_LEVELS, type DgLevel } from '@tangwong/games';

/** What the person who starts a draw & guess game chose for its words: category ids (none chosen means every category) and the level. */
export interface DgPick {
  cats: string[];
  level: DgLevel;
  /** A lightning round: 40 seconds to draw, 20 at most once somebody has guessed it. */
  lightning: boolean;
}

const KEY = 'tw-dg-pick';
export const DG_PICK_DEFAULT: DgPick = { cats: [], level: 'mix', lightning: false };

/** The saved choice, with anything unknown dropped, so an old or damaged value never breaks the screen. */
export function readPick(raw: string | null): DgPick {
  try {
    const o = JSON.parse(raw ?? 'null') as Partial<DgPick> | null;
    const ids = new Set(DG_CATEGORY_LIST.map((c) => c.id));
    const cats = Array.isArray(o?.cats) ? o.cats.filter((c): c is string => typeof c === 'string' && ids.has(c)) : [];
    const level = DG_LEVELS.find((l) => l === o?.level) ?? 'mix';
    return { cats: [...new Set(cats)], level, lightning: o?.lightning === true };
  } catch {
    return DG_PICK_DEFAULT;
  }
}

export const loadPick = (): DgPick => {
  try {
    return readPick(localStorage.getItem(KEY));
  } catch {
    return DG_PICK_DEFAULT;
  }
};

export const savePick = (p: DgPick) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // a browser that keeps nothing just asks again next time
  }
};

/** Add or take away one category. */
export const togglePick = (p: DgPick, id: string): DgPick => ({
  ...p,
  cats: p.cats.includes(id) ? p.cats.filter((c) => c !== id) : [...p.cats, id],
});

/** One line for the button: which categories and how hard. */
export function pickSummary(p: DgPick): string {
  const n = p.cats.length;
  const what =
    n === 0 || n === DG_CATEGORY_LIST.length
      ? 'ทุกหมวด'
      : n === 1
        ? (DG_CATEGORY_LIST.find((c) => c.id === p.cats[0])?.th ?? '1 หมวด')
        : `${n} หมวด`;
  return `${what} · ${DG_LEVEL_NAMES[p.level]}${p.lightning ? ' · สายฟ้า' : ''}`;
}
