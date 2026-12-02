// In-page pixel editor for the seated poses (poses-pilot.html). Mock-up only; nothing here reaches the game.
// Same approach as the phone editor in char-pilot.ts: canvases drawn at whole-number zoom, no smoothing.
// A drawing is a 16 x 40 grid of '#RRGGBB' strings ('' = transparent), saved per pose in localStorage and
// readable/writable as an .xlsx with the same layout as sit_phone_template.xlsx (ExcelJS loaded on demand).

export const GW = 16;
export const GH = 40;
const ZOOM = 10;
const STORE = 'poses-pilot-edit-';

export interface EditorPose {
  key: string;
  th: string;
  /** sheet name in the .xlsx */
  sheet: string;
  side: boolean;
  /** draws the reference (the character's own composite) into a 16 x 40 canvas */
  ref: (g: CanvasRenderingContext2D) => void;
}
export interface EditorCtx {
  poses: EditorPose[];
  /** phone and book colours to offer next to the character's own */
  extraColors: () => string[];
  /** furniture scene with the drawn sprite on it; returns its size in art pixels */
  drawScene: (g: CanvasRenderingContext2D, pose: EditorPose, sprite: HTMLCanvasElement, mirror: boolean) => void;
  sceneSize: (pose: EditorPose) => [number, number];
}

const hex = (r: number, g: number, b: number) =>
  `#${[r, g, b]
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`;

function toCanvas(px: string[]): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = GW;
  c.height = GH;
  const g = c.getContext('2d')!;
  for (let i = 0; i < px.length; i++) {
    if (!px[i]) continue;
    g.fillStyle = px[i]!;
    g.fillRect(i % GW, Math.floor(i / GW), 1, 1);
  }
  return c;
}

function loadScript(src: string): Promise<void> {
  return new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => ok();
    s.onerror = () => fail(new Error(src));
    document.head.append(s);
  });
}
// biome-ignore lint/suspicious/noExplicitAny: ExcelJS is loaded from a CDN without types
async function excel(): Promise<any> {
  // biome-ignore lint/suspicious/noExplicitAny: same
  const w = window as any;
  if (!w.ExcelJS) await loadScript('https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js');
  return w.ExcelJS;
}

const REF_COL = 2; // B
const DRAW_COL = 20; // T
const ROW0 = 4;

// biome-ignore lint/suspicious/noExplicitAny: ExcelJS worksheet
function readSheet(ws: any): string[] {
  const out: string[] = new Array(GW * GH).fill('');
  for (let y = 0; y < GH; y++) {
    for (let x = 0; x < GW; x++) {
      const f = ws.getCell(ROW0 + y, DRAW_COL + x).fill;
      const argb: string | undefined = f?.type === 'pattern' && f.pattern === 'solid' ? f.fgColor?.argb : undefined;
      if (argb && argb.length >= 6) {
        const c = argb.slice(-6).toUpperCase();
        if (c !== 'FFFFFF') out[y * GW + x] = `#${c}`;
      }
    }
  }
  return out;
}

export function initEditor(host: HTMLElement, ctx: EditorCtx) {
  const state = new Map<string, string[]>();
  const refs = new Map<string, string[]>();
  const redraw = new Map<string, () => void>();
  const blank = () => new Array<string>(GW * GH).fill('');

  const refPixels = (p: EditorPose): string[] => {
    const c = document.createElement('canvas');
    c.width = GW;
    c.height = GH;
    const g = c.getContext('2d')!;
    p.ref(g);
    const d = g.getImageData(0, 0, GW, GH).data;
    const out = blank();
    for (let i = 0; i < GW * GH; i++) if (d[i * 4 + 3]! > 200) out[i] = hex(d[i * 4]!, d[i * 4 + 1]!, d[i * 4 + 2]!);
    return out;
  };
  const paletteOf = (px: string[]): string[] => {
    const n = new Map<string, number>();
    for (const c of px) if (c) n.set(c, (n.get(c) ?? 0) + 1);
    return [...n.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 14)
      .map((e) => e[0]);
  };
  const save = (p: EditorPose) => {
    try {
      localStorage.setItem(STORE + p.key, JSON.stringify(state.get(p.key)));
    } catch {
      /* private mode: ignore */
    }
  };

  for (const p of ctx.poses) {
    refs.set(p.key, refPixels(p));
    let saved: string[] | null = null;
    try {
      const raw = localStorage.getItem(STORE + p.key);
      if (raw) saved = JSON.parse(raw);
    } catch {
      saved = null;
    }
    state.set(p.key, saved && saved.length === GW * GH ? saved : blank());
  }

  const exportXlsx = async () => {
    const X = await excel();
    const wb = new X.Workbook();
    for (const p of ctx.poses) {
      const ws = wb.addWorksheet(p.sheet);
      ws.getCell('A1').value = `${p.th}  (${p.sheet})`;
      ws.getCell('A1').font = { name: 'TH Sarabun New', size: 18, bold: true };
      ws.getCell('A2').value = 'ซ้าย: ภาพอ้างอิง · ขวา: ภาพที่วาด (16 กว้าง x 40 สูง) · ช่องไม่ระบายสี = โปร่งใส';
      ws.getCell('A3').value = 'ภาพอ้างอิง (ห้ามแก้)';
      ws.getCell('T3').value = 'วาดตรงนี้';
      for (let c = 1; c <= 36; c++) ws.getColumn(c).width = 1.4;
      for (let r = ROW0; r < ROW0 + GH; r++) ws.getRow(r).height = 11;
      const ref = refs.get(p.key)!;
      const mine = state.get(p.key)!;
      for (let y = 0; y < GH; y++) {
        for (let x = 0; x < GW; x++) {
          const a = ws.getCell(ROW0 + y, REF_COL + x);
          const b = ws.getCell(ROW0 + y, DRAW_COL + x);
          if (ref[y * GW + x])
            a.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${ref[y * GW + x]!.slice(1)}` } };
          if (mine[y * GW + x])
            b.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${mine[y * GW + x]!.slice(1)}` } };
        }
      }
      const pal = [...paletteOf(ref), ...ctx.extraColors()];
      pal.forEach((c, i) => {
        ws.getCell(46, 2 + i * 2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${c.slice(1)}` } };
      });
    }
    const buf: ArrayBuffer = await wb.xlsx.writeBuffer();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    );
    a.download = 'sit_phone_drawing.xlsx';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const importXlsx = async (file: File, note: HTMLElement) => {
    const X = await excel();
    const wb = new X.Workbook();
    await wb.xlsx.load(await file.arrayBuffer());
    let n = 0;
    for (const p of ctx.poses) {
      const ws = wb.getWorksheet(p.sheet);
      if (!ws) continue;
      const px = readSheet(ws);
      if (px.some(Boolean)) {
        state.set(p.key, px);
        save(p);
        redraw.get(p.key)?.();
        n++;
      }
    }
    note.textContent = `นำเข้าแล้ว ${n} ท่า จาก ${file.name}`;
  };

  const bar = document.createElement('div');
  bar.className = 'row';
  bar.style.margin = '0 0 12px';
  const note = document.createElement('small');
  note.style.cssText = 'font-size:12px;color:var(--ink2);align-self:center';
  const mkBtn = (label: string, fn: () => void, parent: HTMLElement = bar) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn';
    b.textContent = label;
    b.onclick = fn;
    parent.append(b);
    return b;
  };
  mkBtn('ส่งออก .xlsx (ทุกท่า)', () => void exportXlsx().catch((e) => (note.textContent = `ส่งออกไม่ได้: ${e.message}`)));
  const file = document.createElement('input');
  file.type = 'file';
  file.accept = '.xlsx';
  file.hidden = true;
  file.onchange = () => {
    const f = file.files?.[0];
    if (f) void importXlsx(f, note).catch((e) => (note.textContent = `นำเข้าไม่ได้: ${e.message}`));
    file.value = '';
  };
  mkBtn('นำเข้า .xlsx (ทุกท่า)', () => file.click());
  bar.append(file, note);
  host.append(bar);

  for (const p of ctx.poses) {
    const card = document.createElement('div');
    card.className = 'scene';
    card.style.maxWidth = 'none';
    const title = document.createElement('b');
    title.textContent = p.th;
    const row = document.createElement('div');
    row.className = 'row';
    row.style.gap = '16px';

    const mk = (zoom: number) => {
      const c = document.createElement('canvas');
      c.width = GW;
      c.height = GH;
      c.style.cssText = `width:${GW * zoom}px;height:${GH * zoom}px;image-rendering:pixelated;border:2px solid var(--ink);border-radius:6px;background:#dfe9cf`;
      return c;
    };
    const lab = (t: string) => {
      const s = document.createElement('small');
      s.textContent = t;
      s.style.cssText = 'display:block;font-size:12px;color:var(--ink2)';
      return s;
    };
    const refC = mk(ZOOM);
    const edC = mk(ZOOM);
    edC.style.cursor = 'crosshair';
    edC.style.touchAction = 'none';
    edC.oncontextmenu = (e) => e.preventDefault();
    const rg = refC.getContext('2d')!;
    const eg = edC.getContext('2d')!;
    const refPx = refs.get(p.key)!;
    rg.drawImage(toCanvas(refPx), 0, 0);

    let color = paletteOf(refPx)[0] ?? '#3A3A50';
    let tool: 'paint' | 'erase' = 'paint';
    const sw = document.createElement('div');
    sw.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px;max-width:260px;margin:6px 0';
    const cur = document.createElement('div');
    cur.style.cssText = 'width:26px;height:26px;border:2px solid var(--ink);border-radius:6px';
    const setColor = (c: string) => {
      color = c;
      tool = 'paint';
      cur.style.background = c;
      picker.value = c.toLowerCase();
    };
    const picker = document.createElement('input');
    picker.type = 'color';
    picker.value = color.toLowerCase();
    picker.oninput = () => setColor(picker.value.toUpperCase());
    for (const c of [...paletteOf(refPx), ...ctx.extraColors()]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', c);
      b.style.cssText = `width:22px;height:22px;border:2px solid var(--ink);border-radius:5px;padding:0;cursor:pointer;background:${c}`;
      b.onclick = () => setColor(c);
      sw.append(b);
    }
    cur.style.background = color;

    const prev1 = document.createElement('canvas');
    prev1.width = GW;
    prev1.height = GH;
    prev1.style.cssText = 'image-rendering:pixelated;background:#dfe9cf;border-radius:4px';
    const prev4 = mk(4);
    const [sw0, sh0] = ctx.sceneSize(p);
    const scene = document.createElement('canvas');
    scene.width = sw0;
    scene.height = sh0;
    scene.style.cssText = `width:${sw0 * 4}px;height:${sh0 * 4}px;image-rendering:pixelated;border-radius:6px;border:2px solid var(--ink)`;
    let mirror = false;

    const draw = () => {
      const px = state.get(p.key)!;
      eg.clearRect(0, 0, GW, GH);
      eg.drawImage(toCanvas(px), 0, 0);
      const spr = toCanvas(px);
      const g1 = prev1.getContext('2d')!;
      g1.clearRect(0, 0, GW, GH);
      g1.drawImage(spr, 0, 0);
      const g4 = prev4.getContext('2d')!;
      g4.clearRect(0, 0, GW, GH);
      g4.drawImage(spr, 0, 0);
      const sg = scene.getContext('2d')!;
      sg.clearRect(0, 0, sw0, sh0);
      ctx.drawScene(sg, p, spr, mirror);
      // grid lines on the editor
      grid.getContext('2d')!.clearRect(0, 0, GW * ZOOM, GH * ZOOM);
      const gg = grid.getContext('2d')!;
      gg.strokeStyle = 'rgba(0,0,0,.18)';
      gg.lineWidth = 1;
      gg.beginPath();
      for (let x = 0; x <= GW; x++) {
        gg.moveTo(x * ZOOM + 0.5, 0);
        gg.lineTo(x * ZOOM + 0.5, GH * ZOOM);
      }
      for (let y = 0; y <= GH; y++) {
        gg.moveTo(0, y * ZOOM + 0.5);
        gg.lineTo(GW * ZOOM, y * ZOOM + 0.5);
      }
      gg.stroke();
    };
    // the editor shows the drawing at 10x on a 160 x 400 overlay canvas with grid lines
    const grid = document.createElement('canvas');
    grid.width = GW * ZOOM;
    grid.height = GH * ZOOM;
    grid.style.cssText = 'position:absolute;left:2px;top:2px;pointer-events:none';
    const edWrap = document.createElement('div');
    edWrap.style.position = 'relative';
    edWrap.append(edC, grid);
    const refWrap = document.createElement('div');
    refWrap.style.position = 'relative';
    refWrap.append(refC);

    const paint = (e: PointerEvent, erase: boolean) => {
      const r = edC.getBoundingClientRect();
      const x = Math.floor(((e.clientX - r.left) / r.width) * GW);
      const y = Math.floor(((e.clientY - r.top) / r.height) * GH);
      if (x < 0 || y < 0 || x >= GW || y >= GH) return;
      state.get(p.key)![y * GW + x] = erase || tool === 'erase' ? '' : color;
      draw();
    };
    let down: 'p' | 'e' | null = null;
    edC.onpointerdown = (e) => {
      edC.setPointerCapture(e.pointerId);
      down = e.button === 2 ? 'e' : 'p';
      paint(e, down === 'e');
    };
    edC.onpointermove = (e) => {
      if (down) paint(e, down === 'e');
    };
    edC.onpointerup = () => {
      down = null;
    };
    edC.onpointercancel = () => {
      down = null;
    };
    redraw.set(p.key, draw);

    const col1 = document.createElement('div');
    col1.append(lab('ภาพอ้างอิง (ของตัวละครตอนนี้)'), refWrap);
    const col2 = document.createElement('div');
    col2.append(lab('วาดตรงนี้ (คลิก/ลากเพื่อระบาย · คลิกขวาลบ)'), edWrap);
    const col3 = document.createElement('div');
    const btns = document.createElement('div');
    btns.className = 'row';
    btns.style.cssText = 'gap:6px;margin:6px 0';
    mkBtn(
      'เริ่มจากภาพอ้างอิง',
      () => {
        state.set(p.key, [...refPx]);
        draw();
      },
      btns,
    );
    mkBtn(
      'ล้าง',
      () => {
        state.set(p.key, blank());
        draw();
      },
      btns,
    );
    mkBtn('ยางลบ', () => (tool = 'erase'), btns);
    mkBtn(
      'บันทึก',
      () => {
        save(p);
        saved.textContent = 'บันทึกแล้ว (ในเบราว์เซอร์นี้)';
      },
      btns,
    );
    mkBtn(
      'ดาวน์โหลด PNG',
      () => {
        const a = document.createElement('a');
        a.href = toCanvas(state.get(p.key)!).toDataURL('image/png');
        a.download = `${p.sheet}.png`;
        a.click();
      },
      btns,
    );
    const saved = document.createElement('small');
    saved.style.cssText = 'font-size:12px;color:var(--ink2)';
    const colorRow = document.createElement('div');
    colorRow.style.cssText = 'display:flex;gap:8px;align-items:center';
    colorRow.append(cur, picker, lab('สีที่ใช้ · ช่องสีด้านล่างคือสีของตัวละคร มือถือ หนังสือ'));
    col3.append(colorRow, sw, btns, saved);
    const pv = document.createElement('div');
    pv.style.cssText = 'display:flex;gap:10px;align-items:flex-end;margin-top:6px';
    const p1 = document.createElement('div');
    p1.append(lab('1x'), prev1);
    const p4 = document.createElement('div');
    p4.append(lab('4x'), prev4);
    pv.append(p1, p4);
    col3.append(pv);
    const col4 = document.createElement('div');
    const cap = lab(p.side ? 'ตัวอย่างบนเก้าอี้ (4x)' : 'ตัวอย่างบนโซฟา (4x)');
    col4.append(cap, scene);
    if (p.side) {
      const lbl = document.createElement('label');
      lbl.style.cssText = 'font-size:12px;display:block;margin-top:4px';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.onchange = () => {
        mirror = cb.checked;
        draw();
      };
      lbl.append(cb, ' ดูฝั่งซ้าย (ภาพกลับด้านอัตโนมัติ)');
      col4.append(lbl);
    }
    row.append(col1, col2, col3, col4);
    card.append(title, row);
    host.append(card);
    draw();
  }
}
