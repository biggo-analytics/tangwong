import type { ChessPair, ChessSq } from '@tangwong/games';

/**
 * The chess piece pictures: pixel-art PNGs in src/art/chess (a set per colour, 16–18 × 28 px, transparent, with an
 * outline, a light halo and a soft cast shadow baked in). Vite turns them into URLs; the board draws them
 * straight onto its canvas at whole-pixel scale.
 */
export type SetName = 'white' | 'blue' | 'gold' | 'black';
export type Kind = 'P' | 'N' | 'B' | 'R' | 'Q' | 'K';

const URLS = import.meta.glob<string>('../../art/chess/*.png', { eager: true, query: '?url', import: 'default' });
const FILE: Record<Kind, string> = { P: 'pawn', N: 'knight', B: 'bishop', R: 'rook', Q: 'queen', K: 'king' };

/** The set for the side that moves first, and the set for the other side. */
export const PAIR_SETS: Record<ChessPair, readonly [SetName, SetName]> = {
  wb: ['white', 'blue'],
  wk: ['white', 'black'],
  gk: ['gold', 'black'],
  gb: ['gold', 'blue'],
};
export const SET_NAME: Record<SetName, string> = { white: 'ขาว', blue: 'น้ำเงิน', gold: 'ทอง', black: 'ดำ' };
/** A mid-tone of each set, for the little colour chip beside a portrait. */
export const SET_BODY: Record<SetName, string> = {
  white: '#cbdfe9',
  blue: '#48519c',
  gold: '#ffe37d',
  black: '#535b83',
};
/** Height of every sprite in art pixels (the board makes room for what stands above its square). */
export const SPRITE_H = 28;

export const kindOf = (p: ChessSq): Kind => p.toUpperCase() as Kind;
export const spriteUrl = (set: SetName, kind: Kind): string => URLS[`../../art/chess/${set}-${FILE[kind]}.png`] ?? '';

const imgs = new Map<string, HTMLImageElement>();
let loading: Promise<void> | null = null;

/** Load every piece picture once; resolves when all are decoded (a missing one is skipped, not fatal). */
export function loadChessSprites(): Promise<void> {
  loading ??= Promise.all(
    (Object.keys(PAIR_SETS) as ChessPair[])
      .flatMap((k) => PAIR_SETS[k])
      .filter((s, i, a) => a.indexOf(s) === i)
      .flatMap((set) =>
        (Object.keys(FILE) as Kind[]).map(
          (kind) =>
            new Promise<void>((done) => {
              const img = new Image();
              img.onload = () => {
                imgs.set(`${set}-${kind}`, img);
                done();
              };
              img.onerror = () => done();
              img.src = spriteUrl(set, kind);
            }),
        ),
      ),
  ).then(() => undefined);
  return loading;
}

export const spriteImg = (set: SetName, kind: Kind): HTMLImageElement | undefined => imgs.get(`${set}-${kind}`);
