// What a player looks like on a หาสายลับ card: their own avatar (the layered LimeZu character), dressed in the role's
// outfit and accessory when the pack has one that fits. Pure data and small helpers; spy-scenes.ts draws the picture.
import type { Look } from '@tangwong/protocol';
import { seededLz } from '../lib/look-lz';
import { CHARS } from './chars';
import { DECOR_BY_ID, drawDecor } from './decor';
import { atlases, buildScene, type Figure, loadSpyArt, OWN, SCENES } from './spy-scenes';

/**
 * [outfit, accessory] per role of each place, in the order of the roles in packages/game-spy/src/locations.ts. Numbers
 * index chars.json (outfit = the pack's 132 clothes, accessory = its 84); -1 = nothing fits, so the player's own
 * clothes (or none, for the accessory) stay. Chosen in the design pilot (spy-pilot.html, section 6).
 */
export const ROLE_LOOK: Readonly<Record<string, readonly (readonly [number, number])[]>> = {
  hospital: [
    [130, 72],
    [34, 72],
    [-1, -1],
    [34, 63],
    [-1, -1],
    [-1, -1],
  ],
  school: [
    [104, 64],
    [-1, -1],
    [35, 17],
    [21, 69],
    [37, -1],
    [-1, -1],
  ],
  airport: [
    [-1, 7],
    [107, 27],
    [-1, -1],
    [107, 27],
    [105, -1],
    [-1, -1],
  ],
  restaurant: [
    [34, 77],
    [37, -1],
    [-1, -1],
    [-1, -1],
    [37, 77],
    [-1, -1],
  ],
  supermarket: [
    [-1, -1],
    [-1, -1],
    [-1, -1],
    [21, 63],
    [107, 27],
    [37, 77],
  ],
  beach: [
    [-1, 7],
    [-1, 17],
    [37, 17],
    [-1, 17],
    [-1, -1],
    [-1, -1],
  ],
  cinema: [
    [-1, -1],
    [105, -1],
    [-1, -1],
    [35, -1],
    [-1, 63],
    [-1, -1],
  ],
  office: [
    [105, 7],
    [104, 63],
    [105, 64],
    [-1, 63],
    [-1, -1],
    [-1, -1],
  ],
  hotel: [
    [105, -1],
    [-1, -1],
    [64, 17],
    [-1, -1],
    [21, 63],
    [37, -1],
  ],
  zoo: [
    [34, 72],
    [64, 17],
    [-1, 7],
    [105, -1],
    [-1, 17],
    [-1, -1],
  ],
  fitness: [
    [64, 17],
    [-1, -1],
    [105, -1],
    [-1, -1],
    [-1, -1],
    [-1, -1],
  ],
  bank: [
    [105, -1],
    [-1, -1],
    [21, 63],
    [107, 27],
    [104, 63],
    [107, 27],
  ],
  train: [
    [-1, -1],
    [105, -1],
    [107, 27],
    [107, 17],
    [-1, -1],
    [-1, -1],
  ],
  wedding: [
    [-1, 80],
    [104, -1],
    [-1, -1],
    [-1, 17],
    [21, 49],
    [-1, -1],
  ],
  amusement: [
    [64, 17],
    [-1, -1],
    [105, -1],
    [-1, 80],
    [-1, -1],
    [-1, -1],
  ],
  cafe: [
    [37, 44],
    [-1, -1],
    [34, 77],
    [-1, 63],
    [-1, 63],
    [-1, -1],
  ],
  library: [
    [100, 63],
    [-1, -1],
    [34, 63],
    [-1, -1],
    [-1, 63],
    [-1, -1],
  ],
  barber: [
    [34, 49],
    [-1, -1],
    [37, -1],
    [-1, -1],
    [-1, -1],
    [-1, -1],
  ],
  gas: [
    [65, 17],
    [-1, 17],
    [-1, -1],
    [64, 17],
    [37, 17],
    [65, 17],
  ],
  cruise: [
    [107, 29],
    [-1, -1],
    [34, 77],
    [37, -1],
    [104, -1],
    [109, 17],
  ],
  police: [
    [107, 26],
    [116, 32],
    [-1, -1],
    [71, 35],
    [104, 63],
    [35, -1],
  ],
  museum: [
    [105, 63],
    [-1, 7],
    [107, 27],
    [99, 35],
    [-1, -1],
    [-1, 17],
  ],
  farm: [
    [99, 17],
    [-1, 17],
    [34, 72],
    [-1, -1],
    [-1, 7],
    [65, 17],
  ],
  spa: [
    [130, -1],
    [-1, -1],
    [105, -1],
    [37, 72],
    [21, 63],
    [-1, -1],
  ],
  homekitchen: [
    [-1, -1],
    [-1, -1],
    [-1, -1],
    [-1, -1],
    [-1, -1],
    [-1, -1],
  ],
  bookstore: [
    [-1, -1],
    [-1, -1],
    [-1, 63],
    [105, -1],
    [-1, -1],
    [-1, -1],
  ],
  concert: [
    [-1, 17],
    [-1, 44],
    [-1, -1],
    [116, -1],
    [-1, 17],
    [107, 27],
  ],
  park: [
    [-1, 17],
    [-1, -1],
    [-1, -1],
    [37, 17],
    [-1, -1],
    [-1, -1],
  ],
  arcade: [
    [-1, -1],
    [-1, 44],
    [-1, -1],
    [-1, -1],
    [-1, 63],
    [-1, -1],
  ],
  meeting: [
    [21, 69],
    [105, 64],
    [104, -1],
    [-1, -1],
    [104, 63],
    [-1, -1],
  ],
  military: [
    [-1, 27],
    [107, 26],
    [34, 72],
    [116, 32],
    [34, 77],
    [-1, 27],
  ],
  space: [
    [-1, -1],
    [64, 17],
    [34, 63],
    [107, 26],
    [34, 72],
    [-1, -1],
  ],
  lab: [
    [34, 63],
    [34, 59],
    [107, 27],
    [34, 64],
    [-1, -1],
    [65, 17],
  ],
  clothing: [
    [105, -1],
    [-1, -1],
    [-1, 63],
    [21, 63],
    [105, -1],
    [-1, 69],
  ],
  toyshop: [
    [-1, -1],
    [-1, -1],
    [-1, -1],
    [-1, 80],
    [65, 63],
    [-1, -1],
  ],
  laundry: [
    [-1, -1],
    [-1, -1],
    [37, -1],
    [65, 17],
    [-1, -1],
    [64, 17],
  ],
  worship: [
    [116, -1],
    [-1, -1],
    [35, -1],
    [-1, 7],
    [-1, -1],
    [105, -1],
  ],
  stadium: [
    [64, 17],
    [65, 17],
    [-1, -1],
    [35, 17],
    [104, -1],
    [-1, 17],
  ],
  florist: [
    [-1, -1],
    [-1, -1],
    [-1, -1],
    [64, 17],
    [-1, 80],
    [-1, -1],
  ],
  vet: [
    [34, 72],
    [130, 72],
    [-1, -1],
    [105, -1],
    [-1, -1],
    [-1, -1],
  ],
};

/**
 * The avatar has no gender, so the wedding card (a bride's dress or a groom's suit) goes by the hair: the long styles of
 * the pack (groups 4, 9, 15, 26, 27, 28, 29) wear the dress, the rest the suit.
 */
export const LONG_HAIR_GROUPS: ReadonlySet<number> = new Set([4, 9, 15, 26, 27, 28, 29]);

/** The player's own parts as a figure; a player with an older, non-layered look gets the pilot's default avatar. */
export function avatarOf(look: Look | undefined | null, uid?: string): Partial<Figure> {
  const lz = look?.lz ?? (uid ? seededLz(uid) : undefined);
  if (lz)
    return { body: lz.body, eyes: lz.eyes, outfit: lz.outfit, hair: lz.hair, acc: lz.acc >= 0 ? lz.acc : undefined };
  return { ...OWN, body: (look?.skin ?? 2) % CHARS.body.length };
}

/** Does this avatar wear the bride's dress on the wedding card (long hair), or the groom's suit? */
export const wearsDress = (avatar: Partial<Figure>): boolean =>
  LONG_HAIR_GROUPS.has(CHARS.hair[avatar.hair ?? OWN.hair!]?.g ?? 0);

/** The figure of a player in a place, as overrides for the scene's figure: own avatar plus the role's outfit and accessory. */
export function roleFigure(
  location: string,
  role: number,
  look: Look | undefined | null,
  uid?: string,
): Partial<Figure> {
  const own = avatarOf(look, uid);
  const [outfit, acc] = ROLE_LOOK[location]?.[role] ?? [-1, -1];
  return { ...own, outfit: outfit >= 0 ? outfit : own.outfit, acc: acc >= 0 ? acc : own.acc };
}

const cards = new Map<string, Promise<HTMLCanvasElement>>();
const keyOf = (f: Partial<Figure>) => [f.body, f.eyes, f.outfit, f.hair, f.acc].join('.');

/** Attach the rejection handler immediately, even if the panel closes before its first effect.
 * Missing scenes stay missing. A failed image load or render can be retried the next time the card opens. */
function picture(key: string, scene: string, figure?: Partial<Figure>): Promise<HTMLCanvasElement> {
  const cached = cards.get(key);
  if (cached) return cached;
  const spec = SCENES[scene];
  const pending = spec
    ? loadSpyArt().then(() => (figure ? buildScene(scene, spec, figure) : buildScene(scene, spec)))
    : Promise.reject<HTMLCanvasElement>(new Error(`no scene ${scene}`));
  cards.set(key, pending);
  void pending.catch(() => {
    if (spec) cards.delete(key);
  });
  return pending;
}

/** The card picture (112x80) of a place for one player: their avatar in the role's clothes, in the place. */
export function placeCard(location: string, role: number, look: Look | undefined | null): Promise<HTMLCanvasElement> {
  const fig = roleFigure(location, role, look);
  // the wedding has two cards: the bride's dress for long hair, the groom's suit for the rest
  const scene = location === 'wedding' && !wearsDress(fig) ? 'wedding-m' : location;
  return picture(`${scene}|${keyOf(fig)}`, scene, fig);
}

/** The spy's card picture: the dim room, as drawn in the pilot. */
export function spyCard(): Promise<HTMLCanvasElement> {
  return picture('spy', 'spy');
}

/** A player's head (16x20) for the player chips, drawn from their layered look. */
export { drawHead } from './spy-scenes';

/** The little LimeZu piece that stands for a place on its card (24 x 24): a piece of the pilot's choice, else the biggest prop that fits. */
const ICON_PIECE: Record<string, string> = {
  hospital: 'clipboard',
  restaurant: 'burger',
  office: 'laptop-open-2',
  cafe: 'coffee-machine',
  library: 'spellbook-blue',
  school: 'globe-grey',
  spy: 'safe-small',
};
function iconPiece(location: string): string | null {
  if (ICON_PIECE[location]) return ICON_PIECE[location]!;
  const spec = SCENES[location];
  let best: [string, number] | null = null;
  for (const p of [...(spec?.back ?? []), ...(spec?.front ?? [])]) {
    const d = DECOR_BY_ID.get(p.id);
    if (!d || d.w > 24 || d.h > 24 || /window|clock|curtain|sign|board/.test(p.id)) continue;
    if (!best || d.w * d.h > best[1]) best = [p.id, d.w * d.h];
  }
  return best?.[0] ?? null;
}

/** Draw a place's icon on a 24 x 24 canvas (after loadSpyArt). */
export function drawPlaceIcon(cv: HTMLCanvasElement, location: string) {
  const g = cv.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  g.clearRect(0, 0, cv.width, cv.height);
  const d = DECOR_BY_ID.get(iconPiece(location) ?? '');
  if (d)
    drawDecor(
      g,
      atlases().decor,
      d,
      Math.floor((cv.width - d.w) / 2),
      cv.height - Math.floor((cv.height - d.h) / 2) - 1,
    );
}
