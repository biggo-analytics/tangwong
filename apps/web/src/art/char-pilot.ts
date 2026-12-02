// Local mock-up of a character editor (char-pilot.html): the layered LimeZu parts composed on canvases.
import cat from './chars.json';

type Part = { id: string; g?: number; c?: number; name?: string; label: string };
type Layer = 'body' | 'eyes' | 'outfit' | 'hair' | 'acc';
const LAYERS: Layer[] = ['body', 'eyes', 'outfit', 'hair', 'acc'];
const C = cat as unknown as Record<Layer, Part[]> & { dir: string };

interface Pick {
  body: number;
  eyes: number;
  outfit: number;
  hair: number;
  acc: number; // -1 none
}

// one promise per part, so every card waiting for the same picture gets it
const imgs = new Map<string, Promise<HTMLImageElement>>();
function img(layer: Layer, id: string): Promise<HTMLImageElement> {
  const key = `${layer}/${id}`;
  let p = imgs.get(key);
  if (!p) {
    p = new Promise((ok) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => ok(i);
      i.src = `${C.dir}/${layer}/${id}.png`;
    });
    imgs.set(key, p);
  }
  return p;
}

/** Draw one 16×32 frame (col, row of the cropped sheet) of a pick onto g at (x, y). */
async function frame(g: CanvasRenderingContext2D, p: Pick, col: number, row: number, x = 0, y = 0) {
  for (const l of LAYERS) {
    const i = p[l];
    if (i < 0) continue;
    const part = C[l][i];
    if (!part) continue;
    const im = await img(l, part.id);
    if (im.naturalWidth) g.drawImage(im, col * 16, row * 32, 16, 32, x, y, 16, 32);
  }
}

/** A canvas showing a pick: the whole body, the head (hair, accessories), or just the face (eyes). */
function thumb(p: Pick, head: boolean | 'face' | 'torso'): HTMLCanvasElement {
  const c = document.createElement('canvas');
  if (head === 'torso') {
    // the clothes: chest to feet
    c.width = 12;
    c.height = 10;
    void frame(c.getContext('2d')!, p, 3, 0, -2, -21);
    return c;
  }
  if (head === 'face') {
    // eyes are tiny: a band across the face only, so they fill the card
    c.width = 12;
    c.height = 8;
    c.style.width = '48px';
    c.style.height = '32px';
    void frame(c.getContext('2d')!, p, 3, 0, -2, -16);
    return c;
  }
  c.width = 16;
  c.height = head ? 18 : 32;
  // whole-number zoom so the pixels keep their shape (3× for a head, 2× for the whole body)
  c.style.width = head ? '48px' : '32px';
  c.style.height = head ? '54px' : '64px';
  const g = c.getContext('2d')!;
  // front still frame (row 0, column 3); the head (hair to chin) is rows 6–23 of the 32px frame
  void frame(g, p, 3, 0, 0, head ? -6 : 0);
  return c;
}

const groups = (l: Layer) => {
  const m = new Map<number, number[]>();
  C[l].forEach((p, i) => {
    const g = p.g ?? i;
    m.set(g, [...(m.get(g) ?? []), i]);
  });
  return m;
};

const rnd = (n: number) => Math.floor(Math.random() * n);
const randomPick = (): Pick => ({
  body: rnd(C.body.length),
  eyes: rnd(C.eyes.length),
  outfit: rnd(C.outfit.length),
  hair: rnd(C.hair.length),
  acc: Math.random() < 0.6 ? -1 : rnd(C.acc.length),
});

const TABS: [Layer, string][] = [
  ['body', 'ผิว'],
  ['eyes', 'ตา'],
  ['hair', 'ผม'],
  ['outfit', 'ชุด'],
  ['acc', 'ประดับ'],
];

function editor(root: HTMLElement) {
  let pick: Pick = { body: 1, eyes: 2, outfit: 20, hair: 30, acc: -1 };
  let tab: Layer = 'hair';
  let dir = 3; // right, up, left, down → still/walk order 0..3
  const presets = Array.from({ length: 8 }, randomPick);

  root.innerHTML = `
    <h2>แต่งตัวละคร</h2>
    <div class="stage">
      <canvas width="16" height="32"></canvas>
      <div class="side">
        <div class="turn"><button class="icon" data-turn="-1" aria-label="หมุนซ้าย">◀</button><span>หมุนดู</span><button class="icon" data-turn="1" aria-label="หมุนขวา">▶</button></div>
        <button class="btn" data-random><canvas class="dice" width="10" height="10"></canvas>สุ่มทั้งตัว</button>
      </div>
    </div>
    <div class="label">เริ่มจากแบบสำเร็จ</div>
    <div class="presets"></div>
    <div class="tabs" role="tablist"></div>
    <div class="grid"></div>
    <div class="colors"></div>
    <div class="foot"><button class="btn">แบบเดิม</button><button class="btn primary">บันทึก</button></div>
    <div class="credit">ภาพตัวละคร: LimeZu (limezu.itch.io)</div>`;
  const stage = root.querySelector('.stage canvas') as HTMLCanvasElement;
  const sg = stage.getContext('2d')!;
  sg.imageSmoothingEnabled = false;
  let f = 0;
  setInterval(() => {
    f = (f + 1) % 6;
    const tmp = document.createElement('canvas');
    tmp.width = 16;
    tmp.height = 32;
    const tg = tmp.getContext('2d')!;
    // walk row 2: 6 frames per direction, directions in the order right, up, left, down
    void frame(tg, pick, dir * 6 + f, 2).then(() => {
      sg.clearRect(0, 0, 16, 32);
      sg.drawImage(tmp, 0, 0);
    });
  }, 140);
  drawDice(root.querySelector('.dice') as HTMLCanvasElement);
  for (const b of root.querySelectorAll<HTMLButtonElement>('[data-turn]'))
    b.onclick = () => (dir = (dir + Number(b.dataset.turn) + 4) % 4);
  (root.querySelector('[data-random]') as HTMLButtonElement).onclick = () => {
    pick = randomPick();
    render();
  };
  const pre = root.querySelector('.presets')!;
  for (const p of presets) {
    const b = document.createElement('button');
    b.append(thumb(p, false));
    b.onclick = () => {
      pick = { ...p };
      render();
    };
    pre.append(b);
  }
  const tabs = root.querySelector('.tabs')!;
  for (const [l, name] of TABS) {
    const b = document.createElement('button');
    b.textContent = name;
    b.setAttribute('role', 'tab');
    b.onclick = () => {
      tab = l;
      render();
    };
    tabs.append(b);
  }

  function render() {
    tabs.querySelectorAll('button').forEach((b, i) => {
      b.setAttribute('aria-selected', String(TABS[i]![0] === tab));
    });
    const grid = root.querySelector('.grid')!;
    const colors = root.querySelector('.colors')!;
    grid.replaceChildren();
    colors.replaceChildren();
    const head = tab !== 'outfit';
    if (tab === 'body' || tab === 'eyes') {
      C[tab].forEach((_, i) => {
        const b = document.createElement('button');
        b.className = 'opt';
        b.setAttribute('aria-pressed', String(pick[tab] === i));
        b.append(thumb({ ...pick, [tab]: i }, tab === 'eyes' ? 'face' : head));
        b.onclick = () => {
          pick = { ...pick, [tab]: i };
          render();
        };
        grid.append(b);
      });
      return;
    }
    // styles first (one card per style, in the colour you have), then that style's colours
    const gs = groups(tab);
    const cur = pick[tab];
    const curG = cur >= 0 ? (C[tab][cur]!.g ?? cur) : -1;
    const curC = cur >= 0 ? (C[tab][cur]!.c ?? 1) : 1;
    if (tab === 'acc') {
      const none = document.createElement('button');
      none.className = 'opt';
      none.textContent = 'ไม่ใส่';
      none.setAttribute('aria-pressed', String(cur < 0));
      none.onclick = () => {
        pick = { ...pick, acc: -1 };
        render();
      };
      grid.append(none);
    }
    for (const [g, list] of gs) {
      const same = list.find((i) => C[tab][i]!.c === curC) ?? list[0]!;
      const b = document.createElement('button');
      b.className = 'opt';
      b.title = C[tab][same]!.name ?? `แบบ ${g}`;
      b.setAttribute('aria-pressed', String(g === curG));
      b.append(thumb({ ...pick, [tab]: same }, head));
      b.onclick = () => {
        pick = { ...pick, [tab]: same };
        render();
      };
      grid.append(b);
    }
    if (curG < 0) return;
    const sm = document.createElement('small');
    sm.textContent = 'สี';
    colors.append(sm);
    for (const i of gs.get(curG) ?? []) {
      const b = document.createElement('button');
      b.className = 'sw';
      b.setAttribute('aria-pressed', String(i === cur));
      // a colour dot shows the part it colours: the head for hair and accessories, the body for clothes
      const dot = thumb({ ...pick, [tab]: i }, tab === 'outfit' ? 'torso' : true);
      dot.style.width = '100%';
      dot.style.height = '100%';
      b.append(dot);
      b.onclick = () => {
        pick = { ...pick, [tab]: i };
        render();
      };
      colors.append(b);
    }
  }
  render();
}

/** A pixel die (five pips), in the house colours. */
function drawDice(c: HTMLCanvasElement) {
  const g = c.getContext('2d')!;
  g.fillStyle = '#2E2A44';
  g.fillRect(1, 0, 8, 10);
  g.fillRect(0, 1, 10, 8);
  g.fillStyle = '#F4F1EA';
  g.fillRect(1, 1, 8, 7);
  g.fillStyle = '#D8D1C3';
  g.fillRect(1, 8, 8, 1);
  g.fillStyle = '#5B5BD6';
  for (const [x, y] of [
    [2, 2],
    [7, 2],
    [4, 4],
    [2, 6],
    [7, 6],
  ])
    g.fillRect(x!, y!, 1, 1);
}

// every pose in the pack's sheets: row, Thai name, frames per direction (0 = one strip), used in the game
const POSES: [number, string, number, number, boolean][] = [
  [1, 'ยืน (หายใจ)', 24, 4, true],
  [2, 'เดิน', 24, 4, true],
  [3, 'นอน', 6, 1, true],
  [4, 'นั่ง', 12, 2, true],
  [5, 'นั่ง แบบที่ 2', 12, 2, false],
  [6, 'เล่นมือถือ', 12, 1, false],
  [7, 'อ่านหนังสือ', 12, 1, false],
  [8, 'เข็นรถเข็น', 24, 4, false],
  [9, 'ก้มหยิบของ', 48, 4, false],
  [10, 'ยื่นของขวัญ', 40, 4, false],
  [11, 'ยกของ', 56, 4, false],
  [12, 'ขว้างของ', 56, 4, false],
  [13, 'โดนตี', 24, 4, false],
  [14, 'ต่อย', 24, 4, false],
  [15, 'แทง', 24, 4, false],
  [16, 'ชักปืน', 16, 4, false],
  [17, 'ถือปืน', 24, 4, false],
  [18, 'ยิง', 12, 1, false],
  [19, 'เจ็บ', 12, 1, false],
];
const sheet = new Image();
sheet.src = '/_pilot/premade-01.png';
const list = document.getElementById('poses')!;
const anims: { g: CanvasRenderingContext2D; row: number; from: number; n: number }[] = [];
for (const [row, name, frames, dirs, used] of POSES) {
  const card = document.createElement('div');
  card.className = `pose${used ? ' use' : ''}`;
  const box = document.createElement('div');
  box.className = 'anims';
  const per = frames / dirs;
  for (let d = 0; d < dirs; d++) {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 32;
    box.append(c);
    anims.push({ g: c.getContext('2d')!, row, from: d * per, n: per });
  }
  const t = document.createElement('div');
  t.innerHTML = `<b></b><small></small>`;
  t.querySelector('b')!.textContent = name;
  t.querySelector('small')!.textContent = `${per} ภาพ${dirs > 1 ? ` × ${dirs} ทิศ` : ''}${used ? ' · ใช้ในเกม' : ''}`;
  card.append(box, t);
  list.append(card);
}
let tick = 0;
setInterval(() => {
  tick++;
  if (!sheet.complete) return;
  for (const a of anims) {
    a.g.clearRect(0, 0, 16, 32);
    a.g.drawImage(sheet, (a.from + (tick % a.n)) * 16, a.row * 32, 16, 32, 0, 0, 16, 32);
  }
}, 130);

editor(document.getElementById('desk')!);
editor(document.getElementById('phone')!);

// ---- mock-up: how people in a talk group could be marked on the map -------------------------------------
const MOCK_PEOPLE = [
  { x: 40, name: 'แพรว', g: 0 },
  { x: 80, name: 'ลุงชาญ', g: 0 },
  { x: 140, name: 'ต้น', g: -1 },
  { x: 200, name: 'Kitty', g: 1 },
  { x: 240, name: 'เจ', g: 1 },
];
const GROUP_COL = ['#3DDC84', '#F08A24'];
const mockPicks: Pick[] = MOCK_PEOPLE.map(() => randomPick());
const VARIANTS: [string, string][] = [
  ['ก', 'วงสีที่พื้นใต้เท้า: เห็นเป็นกลุ่มชัด แม้ยืนกระจายกัน'],
  ['ข', 'จุดสีกับรูปฟองคำพูดข้างป้ายชื่อ: เล็ก ไม่รกแผนที่'],
  ['ค', 'เส้นประเชื่อมคนในกลุ่ม: เห็นว่าใครคุยกับใคร แม้อยู่ไกล'],
];
const host = document.querySelector('#groupmock .pose-list')!;
for (const [k, text] of VARIANTS) {
  const card = document.createElement('div');
  card.className = 'pose';
  const c = document.createElement('canvas');
  c.width = 280;
  c.height = 70;
  c.style.width = '840px';
  c.style.height = '210px';
  c.style.maxWidth = '100%';
  const t = document.createElement('div');
  t.innerHTML = '<b></b><small></small>';
  t.querySelector('b')!.textContent = `แบบ ${k}`;
  t.querySelector('small')!.textContent = text;
  card.style.flexDirection = 'column';
  card.style.alignItems = 'flex-start';
  card.append(t, c);
  host.append(card);
  void drawMock(c.getContext('2d')!, k);
}

async function drawMock(g: CanvasRenderingContext2D, k: string) {
  g.imageSmoothingEnabled = false;
  // floor boards like the house
  g.fillStyle = '#E3D8C4';
  g.fillRect(0, 0, 280, 70);
  g.fillStyle = '#D6C9B1';
  for (let y = 8; y < 70; y += 12) g.fillRect(0, y, 280, 1);
  const base = 58;
  if (k === 'ค')
    for (const gi of [0, 1]) {
      const xs = MOCK_PEOPLE.filter((p) => p.g === gi).map((p) => p.x + 8);
      g.fillStyle = GROUP_COL[gi]!;
      for (let x = xs[0]!; x < xs[xs.length - 1]!; x += 4) g.fillRect(x, base - 14, 2, 1);
    }
  for (const [i, p] of MOCK_PEOPLE.entries()) {
    const col = p.g >= 0 ? GROUP_COL[p.g]! : null;
    if (k === 'ก' && col) {
      // a flat ring on the floor under the feet
      g.fillStyle = col;
      for (let a = 0; a < 40; a++) {
        const t2 = (a / 40) * Math.PI * 2;
        g.fillRect(Math.round(p.x + 8 + Math.cos(t2) * 9), Math.round(base + Math.sin(t2) * 3), 1, 1);
      }
    }
    const tmp = document.createElement('canvas');
    tmp.width = 16;
    tmp.height = 32;
    await frame(tmp.getContext('2d')!, mockPicks[i]!, 3, 0);
    g.drawImage(tmp, p.x, base - 31);
    // name tag
    g.font = '7px system-ui, sans-serif';
    const w = Math.ceil(g.measureText(p.name).width) + 6 + (k === 'ข' && col ? 9 : 0);
    const tx = p.x + 8 - w / 2;
    g.fillStyle = 'rgba(30,32,50,.75)';
    g.fillRect(tx, 2, w, 9);
    g.fillStyle = '#fff';
    g.fillText(p.name, tx + 3 + (k === 'ข' && col ? 9 : 0), 9);
    if (k === 'ข' && col) {
      // a tiny speech bubble in the group colour
      g.fillStyle = col;
      g.fillRect(tx + 2, 3, 7, 5);
      g.fillRect(tx + 3, 8, 2, 1);
    }
  }
}
