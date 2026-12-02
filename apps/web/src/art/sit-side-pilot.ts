// Local mock-up: a board-game table set (board-set.ts) with the sitters seen from the side (sit-side-pilot.html).
// Nothing here is wired into the game. "Now" = both players face the camera; "proposed" = the left sitter faces right
// toward the board and the right sitter faces left, using the game's own seatPose numbers and LimeZu's side sit frames.
import type { LayeredLook } from '@tangwong/protocol';
import { type SeatFace, seatPose, showsLegs } from '../world/seat';
import * as A from './art.js';
import { SET, setCanvas, setSeats } from './board-set';
import { CHARS, lzUrls } from './chars';
import { DECOR_BY_ID, loadDecor } from './decor';
import roomsCatalog from './rooms.json';

const W = 96;
const H = 74;
const SET_X = 11;
const SET_Y = 64; // bottom edge of the table picture
const CHAIR_LIFT = SET.tableH - SET.chairTop - SET.chairH;
const POS = '120010200'; // an xo game in progress

const LOOKS: Record<string, LayeredLook> = {
  a: { body: 1, eyes: 0, outfit: 74, hair: 56, acc: -1 } as LayeredLook,
  b: { body: 6, eyes: 1, outfit: 20, hair: 30, acc: -1 } as LayeredLook,
};

const loadImg = (src: string) =>
  new Promise<HTMLImageElement>((ok) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => ok(im);
    im.src = src;
  });

interface Variant {
  id: string;
  /** Face of the left chair's sitter and of the right chair's. */
  faces: [SeatFace, SeatFace];
}

const pic = (id: string) => {
  const d = DECOR_BY_ID.get(id);
  if (!d) throw new Error(`missing decor ${id}`);
  return { x: d.x, y: d.y, w: d.w, h: d.h };
};

function drawScene(cv: HTMLCanvasElement, atlas: HTMLImageElement, rooms: HTMLImageElement, v: Variant) {
  const g = cv.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  cv.width = W;
  cv.height = H;
  const fl = roomsCatalog.floors[0]!;
  for (let ty = 0; ty < H / 16 + 1; ty++)
    for (let tx = 0; tx < W / 16 + 1; tx++) g.drawImage(rooms, fl.x + 16, fl.y + 16, 16, 16, tx * 16, ty * 16, 16, 16);
  g.drawImage(
    setCanvas('xo', atlas, { table: pic('table-wood'), chair: pic('chair-side-dark') }, POS),
    SET_X,
    SET_Y - SET.h,
  );
  const seats = setSeats({ x: SET_X, y: SET_Y });
  const people: { pid: string; x: number; y: number; dir: SeatFace }[] = [];
  seats.forEach((s, i) => {
    const face = v.faces[s.side === 'left' ? 0 : 1];
    const pose =
      face === s.dir ? s : seatPose({ x: s.box[0], y: SET_Y - CHAIR_LIFT }, { w: SET.chairW, h: SET.chairH }, face);
    people.push({ pid: i === 0 ? 'sa' : 'sb', x: pose.x, y: pose.y, dir: face });
  });
  for (const p of people) {
    const spr = A.spriteAnim(p.pid, p.dir, false, 0, true, 0, showsLegs(p.dir));
    g.drawImage(spr, p.x - 9, p.y - (spr.height - 6));
  }
}

async function main() {
  const [atlas, rooms] = await Promise.all([loadDecor(), loadImg(roomsCatalog.atlas)]);
  A.setPersonLz('sa', lzUrls(LOOKS.a!));
  A.setPersonLz('sb', lzUrls(LOOKS.b!));
  void CHARS;
  const variants: Variant[] = [
    { id: 'now', faces: ['down', 'down'] },
    { id: 'side', faces: ['right', 'left'] },
  ];
  const paint = () => {
    if (!A.lzReady('sa') || !A.lzReady('sb')) return;
    for (const v of variants)
      for (const cv of document.querySelectorAll<HTMLCanvasElement>(`canvas[data-v="${v.id}"]`)) {
        drawScene(cv, atlas, rooms, v);
        cv.style.width = `${W * 4}px`;
        cv.style.height = `${H * 4}px`;
      }
  };
  A.onLz(paint);
  const wait = () => {
    if (A.lzReady('sa') && A.lzReady('sb')) {
      paint();
      document.body.dataset.ready = '1';
    } else setTimeout(wait, 100);
  };
  wait();
}
void main();
