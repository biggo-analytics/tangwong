// Local mock-up of the "หาสายลับ" party game cards and in-game screen (spy-pilot.html). The art itself now lives in the
// game's own files (spy-scenes.ts, spy-drawn.ts, spy-icons.ts); this page only lays it out for review.
import * as A from './art.js';
import { DECOR_BY_ID, drawDecor } from './decor';
import { DRAWN, DRAWN_IDS, drawnCanvas } from './spy-drawn';
import { PX } from './spy-icons';
import {
  atlases,
  buildScene,
  drawBack,
  drawHead,
  EDITS,
  type Figure,
  figureCanvas,
  H,
  loadSpyArt,
  OWN,
  ROLE_ACC,
  SCENES,
  W,
} from './spy-scenes';

/** The cards redone after the owner's second round, in sheet order. */
const REDO = ['wedding', 'wedding-m', 'cruise'];

type Opt = 'a' | 'b' | 'c';
/** Figure overrides per option: ก = a role outfit per role, ข = the player's own avatar, ค = own avatar + role accessory. */
export const OPTS: Record<Opt, Record<string, Partial<Figure>>> = {
  a: {
    hospital: { outfit: 130, hair: 14, acc: 72 },
    restaurant: { outfit: 34, hair: 28, acc: 77 },
    office: { outfit: 104, hair: 7 },
    cafe: { outfit: 37, hair: 21 },
    library: { outfit: 100, hair: 49, acc: 63 },
    school: { outfit: 105, hair: 35, acc: 66 },
  },
  b: Object.fromEntries(
    ['hospital', 'restaurant', 'office', 'cafe', 'library', 'school'].map((k) => [k, { ...OWN, acc: undefined }]),
  ),
  c: {
    hospital: { ...OWN, acc: 72 },
    restaurant: { ...OWN, acc: 77 },
    office: { ...OWN, acc: 7 },
    cafe: { ...OWN, acc: 44 },
    library: { ...OWN, acc: 63 },
    school: { ...OWN, acc: 66 },
  },
};

const ICONS: Record<string, string> = {
  hospital: 'clipboard',
  restaurant: 'burger',
  office: 'laptop-open-2',
  cafe: 'coffee-machine',
  library: 'spellbook-blue',
  school: 'globe-grey',
  spy: 'safe-small',
};

function drawIcon(cv: HTMLCanvasElement, key: string) {
  const g = cv.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  const d = DECOR_BY_ID.get(ICONS[key] ?? '');
  if (!d) return;
  drawDecor(g, atlases().decor, d, Math.floor((cv.width - d.w) / 2), cv.height - 1);
}

/** Hold the button to peek, tap it to toggle. */
function wireCard(card: HTMLElement) {
  const btn = card.querySelector<HTMLButtonElement>('[data-hide]');
  if (!btn) return;
  let hidden = card.dataset.state === 'hidden';
  let t0 = 0;
  let wasHidden = false;
  const paint = () => {
    card.dataset.state = hidden ? 'hidden' : 'shown';
    const lbl = btn.querySelector('span');
    if (lbl) lbl.textContent = hidden ? 'แสดงการ์ด' : 'ซ่อนการ์ด';
    btn.setAttribute('aria-pressed', String(hidden));
  };
  btn.addEventListener('pointerdown', () => {
    t0 = performance.now();
    wasHidden = hidden;
    if (hidden) {
      hidden = false;
      paint();
    }
  });
  const up = () => {
    if (!t0) return;
    const held = performance.now() - t0 > 300;
    t0 = 0;
    if (wasHidden) {
      // hidden before: a hold only peeked (hide again), a tap shows for good
      hidden = held;
    } else {
      hidden = true; // shown before: a tap hides
    }
    paint();
  };
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointerleave', () => {
    if (t0 && wasHidden) up();
  });
  btn.addEventListener('keydown', (e) => {
    if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      hidden = !hidden;
      paint();
    }
  });
  paint();
}

const PLAYERS: Figure[] = [
  { x: 0, base: 0, outfit: 9, hair: 3, body: 0 },
  { x: 0, base: 0, outfit: 45, hair: 56, body: 2, eyes: 2 },
  { x: 0, base: 0, outfit: 74, hair: 91, body: 4, eyes: 4 },
  { x: 0, base: 0, outfit: 100, hair: 120, body: 1, eyes: 1 },
  { x: 0, base: 0, outfit: 18, hair: 28, body: 6, eyes: 5 },
];

/** Setup card: how many locations are in play (20 / 30 / all); the round picks that many at random from the pool. */
function wireSetup() {
  const pool = [...document.querySelectorAll<HTMLElement>('#pool .cell b')].map((b) => b.textContent ?? '');
  const root = document.getElementById('setup');
  if (!root) return;
  const grid = root.querySelector<HTMLElement>('.locs.dyn')!;
  let n: number | 'all' = 30;
  const pick = () => {
    const k = n === 'all' ? pool.length : Math.min(n, pool.length);
    const a = [...pool];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j]!, a[i]!];
    }
    grid.replaceChildren(
      ...a.slice(0, k).map((name) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'loc';
        b.textContent = name;
        b.addEventListener('click', () => b.classList.toggle('x'));
        return b;
      }),
    );
    for (const c of root.querySelectorAll('[data-count]')) c.textContent = String(k);
  };
  for (const c of root.querySelectorAll('[data-pool]')) c.textContent = String(pool.length);
  for (const b of root.querySelectorAll<HTMLButtonElement>('.seg button')) {
    b.addEventListener('click', () => {
      n = b.dataset.n === 'all' ? 'all' : Number(b.dataset.n);
      for (const o of root.querySelectorAll('.seg button')) o.setAttribute('aria-pressed', String(o === b));
      pick();
    });
  }
  root.querySelector('[data-reroll]')?.addEventListener('click', pick);
  pick();
}

/** Before / after sheet, close-ups and the catalogue of drawn pieces; also tags the pool cards that carry drawn pieces. */
function buildDrawnSections() {
  const nameOf = new Map<string, string>([
    ['wedding', 'งานแต่ง (ชุดเจ้าสาว)'],
    ['wedding-m', 'งานแต่ง (ชุดสูท)'],
  ]);
  for (const b of document.querySelectorAll<HTMLElement>('#pool .cell')) {
    const k = b.querySelector('canvas')?.dataset.scene;
    if (k && !nameOf.has(k)) nameOf.set(k, b.querySelector('b')?.textContent ?? k);
    if (k && EDITS[k]) {
      const tag = document.createElement('span');
      tag.className = 'dtag';
      tag.textContent = 'วาดเอง';
      b.append(tag);
    }
  }
  const cvs = (k: string, zoom: number, old: boolean) => {
    const c = document.createElement('canvas');
    c.dataset.scene = k;
    c.dataset.outfit = '-1';
    c.dataset.acc = String(ROLE_ACC[k] ?? -1);
    c.dataset.zoom = String(zoom);
    if (old) c.dataset.old = '1';
    return c;
  };
  const pair = (k: string, zoom: number) => {
    const el = document.createElement('div');
    el.className = 'pair';
    const h = document.createElement('h4');
    h.textContent = nameOf.get(k) ?? k;
    const two = document.createElement('div');
    two.className = 'two';
    for (const [old, cap] of [
      [true, 'ก่อน (LimeZu ล้วน)'],
      [false, 'หลัง (เติมชิ้นวาดเอง)'],
    ] as const) {
      const f = document.createElement('figure');
      const cap2 = document.createElement('figcaption');
      cap2.textContent = cap;
      f.append(cvs(k, zoom, old), cap2);
      two.append(f);
    }
    const tag = document.createElement('span');
    tag.className = 'dtag';
    tag.textContent = 'วาดเอง';
    el.append(h, two, tag);
    return el;
  };
  document.getElementById('ba')?.append(...REDO.map((k) => pair(k, 3)));
  document.getElementById('close')?.append(...['wedding', 'wedding-m'].map((k) => pair(k, 4)));
  const cat = document.getElementById('cat');
  for (const id of DRAWN_IDS) {
    const src = drawnCanvas(id);
    const it = document.createElement('div');
    it.className = 'it';
    const c = document.createElement('canvas');
    c.width = src.width;
    c.height = src.height;
    c.getContext('2d')!.drawImage(src, 0, 0);
    c.style.width = `${src.width * 4}px`;
    c.style.height = `${src.height * 4}px`;
    c.style.maxWidth = '440px';
    c.dataset.drawn = id;
    const s = document.createElement('span');
    s.textContent = DRAWN[id]!.th;
    it.append(c, document.createElement('br'), s);
    cat?.append(it);
  }
}

async function main() {
  await loadSpyArt();
  const scenes = new Map<string, HTMLCanvasElement>();
  for (const [k, s] of Object.entries(SCENES)) scenes.set(k, await buildScene(k, s));
  for (const k of Object.keys(SCENES))
    if (k !== 'spy') scenes.set(`${k}:all`, await buildScene(k, SCENES[k]!, { ...OWN, acc: ROLE_ACC[k] }));
  for (const o of ['a', 'b', 'c'] as const)
    for (const [k, over] of Object.entries(OPTS[o]))
      scenes.set(`${k}:${o}`, await buildScene(k, SCENES[k]!, { acc: undefined, ...over }));
  buildDrawnSections();
  for (const cv of document.querySelectorAll<HTMLCanvasElement>('canvas[data-scene]')) {
    const old = cv.dataset.old != null; // the card as it was before the drawn pieces
    let key = cv.dataset.opt ? `${cv.dataset.scene}:${cv.dataset.opt}` : cv.dataset.scene!;
    if (cv.dataset.outfit != null) {
      // the card's person: the player's own avatar wearing the role's LimeZu outfit and/or accessory
      key = `${cv.dataset.scene}:r:${cv.dataset.outfit}:${cv.dataset.acc}${old ? ':old' : ''}`;
      if (!scenes.has(key)) {
        const o = Number(cv.dataset.outfit);
        const a = Number(cv.dataset.acc);
        scenes.set(
          key,
          await buildScene(
            cv.dataset.scene!,
            SCENES[cv.dataset.scene!]!,
            {
              ...OWN,
              ...(o >= 0 ? { outfit: o } : {}),
              acc: a >= 0 ? a : undefined,
            },
            !old,
          ),
        );
      }
    }
    const src = scenes.get(key);
    if (!src) continue;
    cv.width = W;
    cv.height = H;
    const g = cv.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    g.drawImage(src, 0, 0);
    const s = Number(cv.dataset.zoom ?? 3);
    cv.style.width = `${W * s}px`;
    cv.style.height = `${H * s}px`;
  }
  for (const cv of document.querySelectorAll<HTMLCanvasElement>('canvas[data-back]')) {
    cv.width = W;
    cv.height = H;
    const spec = SCENES[cv.dataset.back!]!;
    drawBack(cv, spec.floor, !!spec.dim);
    const s = Number(cv.dataset.zoom ?? 3);
    cv.style.width = `${W * s}px`;
    cv.style.height = `${H * s}px`;
  }
  for (const cv of document.querySelectorAll<HTMLCanvasElement>('canvas[data-fig]')) {
    const [o, a] = cv.dataset.fig!.split(',').map(Number) as [number, number];
    const t = await figureCanvas({
      x: 0,
      base: 32,
      ...OWN,
      ...(o! >= 0 ? { outfit: o } : {}),
      acc: a! >= 0 ? a : undefined,
    } as Figure);
    cv.width = 16;
    cv.height = 32;
    cv.getContext('2d')!.drawImage(t, 0, 0);
  }
  for (const cv of document.querySelectorAll<HTMLCanvasElement>('canvas[data-icon]')) drawIcon(cv, cv.dataset.icon!);
  for (const cv of document.querySelectorAll<HTMLCanvasElement>('canvas[data-head]'))
    await drawHead(cv, PLAYERS[Number(cv.dataset.head)]!);
  for (const c of document.querySelectorAll<HTMLElement>('.gcard')) wireCard(c);
  // collapsible panel in the game screen
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-fold]')) {
    b.addEventListener('click', () => {
      const p = b.closest('.mycard')!;
      const open = p.getAttribute('data-open') !== 'true';
      p.setAttribute('data-open', String(open));
      b.setAttribute('aria-expanded', String(open));
    });
  }
  // private notes: tap a location to cross it off
  for (const b of document.querySelectorAll<HTMLButtonElement>('.loc')) {
    b.addEventListener('click', () => b.classList.toggle('x'));
  }
  wireSetup();
  for (const el of document.querySelectorAll<HTMLElement>('[data-px]')) {
    const ic = PX[el.dataset.px!];
    if (ic) el.innerHTML = A.svgRows(ic.rows, ic.pal);
  }
  document.body.dataset.ready = '1';
}

void main();
