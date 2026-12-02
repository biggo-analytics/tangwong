// Local test page for the furniture catalog (decor-pilot.html): search by Thai or English name, and a
// sample room with items placed the way the map will place them.

import * as A from './art.js';
import {
  DECOR_BY_ID,
  DECOR_CATS,
  DECOR_CREDIT,
  type DecorCat,
  decorSolid,
  decorStyle,
  drawDecor,
  loadDecor,
  searchDecor,
} from './decor';
import chairsUrl from './pilot/chairs.png';
import meetLz from './pilot/meeting-limezu.png';
import meetOffice from './pilot/meeting-office.png';
import shelfTurn from './pilot/shelf-turn.png';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const q = $<HTMLInputElement>('q');
const grid = $('grid');
const cats = $('cats');
let cat: DecorCat | undefined;

function render() {
  const list = searchDecor(q.value, cat);
  $('count').textContent = `${list.length} ชิ้น`;
  grid.replaceChildren(
    ...list.map((d) => {
      const tile = document.createElement('div');
      tile.className = 'tile';
      const pic = document.createElement('div');
      pic.className = 'pic';
      const img = document.createElement('div');
      Object.assign(img.style, decorStyle(d, d.h > 32 || d.w > 32 ? 2 : 3));
      pic.append(img);
      const th = document.createElement('b');
      th.textContent = d.th;
      const en = document.createElement('small');
      en.textContent = `${d.en} · ${DECOR_CATS[d.cat]}`;
      tile.append(pic, th, en);
      return tile;
    }),
  );
}

const all = document.createElement('button');
all.textContent = 'ทั้งหมด';
const buttons: [HTMLButtonElement, DecorCat | undefined][] = [[all, undefined]];
for (const [k, name] of Object.entries(DECOR_CATS) as [DecorCat, string][]) {
  const b = document.createElement('button');
  b.textContent = name;
  buttons.push([b, k]);
}
for (const [b, k] of buttons) {
  b.onclick = () => {
    cat = k;
    for (const [bb, kk] of buttons) bb.setAttribute('aria-pressed', String(kk === cat));
    render();
  };
  cats.append(b);
}
all.setAttribute('aria-pressed', 'true');
q.oninput = render;
document.querySelector('.credit')!.textContent = DECOR_CREDIT;
render();

// a sample living room / office corner: wall, wooden floor, and items placed by id at (x, base)
const ROOM: [string, number, number][] = [
  ['world-map', 20, 40],
  ['notice-board', 120, 36],
  ['scroll', 160, 42],
  ['string-lights', 70, 20],
  ['rug-blue', 52, 112],
  ['bookshelf', 6, 74],
  ['wardrobe', 168, 76],
  ['clock', 150, 74],
  ['palm', 4, 106],
  ['drawer-desk-dark', 70, 84],
  ['office-chair', 82, 96],
  ['floor-lamp-white', 116, 92],
  ['armchair', 130, 104],
  ['plant-big', 172, 108],
  ['globe', 104, 72],
];
(async () => {
  const cv = $<HTMLCanvasElement>('room');
  const S = 4;
  const g = cv.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  g.scale(S, S);
  g.fillStyle = '#E7DCC8';
  g.fillRect(0, 0, 192, 56);
  g.fillStyle = '#CBB89A';
  g.fillRect(0, 52, 192, 4);
  for (let y = 56; y < 112; y += 8) {
    g.fillStyle = (y / 8) % 2 ? '#B98A5A' : '#B3845A';
    g.fillRect(0, y, 192, 8);
    g.fillStyle = '#A27650';
    for (let x = (y / 8) % 2 ? 0 : 20; x < 192; x += 40) g.fillRect(x, y, 1, 8);
  }
  let img: HTMLImageElement;
  try {
    img = await loadDecor();
  } catch {
    g.fillStyle = '#2E2A44';
    g.fillText('ยังไม่มีไฟล์ atlas: รัน node scripts/decor.mjs', 8, 30);
    return;
  }
  const items = ROOM.map(([id, x, base]) => ({ d: DECOR_BY_ID.get(id)!, x, base }));
  // flat things first, then everything else from back to front
  const order = [...items].sort(
    (a, b) => (a.d.kind === 'floor' ? -1 : 0) - (b.d.kind === 'floor' ? -1 : 0) || a.base - b.base,
  );
  for (const it of order) drawDecor(g, img, it.d, it.x, it.base);
  // show what blocks walking
  g.fillStyle = 'rgba(255,60,60,0.35)';
  for (const it of items) {
    const s = decorSolid(it.d, it.x, it.base);
    if (s) g.fillRect(...s);
  }
})();

// the meeting room as the map draws it today: the static map plus its props, cropped to the room
{
  const MEET = { x: 736, y: 96, w: 184, h: 232 };
  const full = document.createElement('canvas');
  full.width = A.WW;
  full.height = A.WH;
  const fg = full.getContext('2d')!;
  fg.drawImage(A.STATIC, 0, 0);
  for (const p of [...A.PROPS].sort((a, b) => a.y - b.y)) p.draw(fg, 0);
  const g = $<HTMLCanvasElement>('meetNow').getContext('2d')!;
  g.drawImage(full, MEET.x, MEET.y, MEET.w, MEET.h, 0, 0, MEET.w, MEET.h);
  $<HTMLImageElement>('meetLz').src = meetLz;
  $<HTMLImageElement>('chairsImg').src = chairsUrl;
  $<HTMLImageElement>('meetOffice').src = meetOffice;
  $<HTMLImageElement>('shelfTurn').src = shelfTurn;
}
