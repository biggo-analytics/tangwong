import type { FestivalId } from '@tangwong/protocol/festival';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { festivals } from './festival-content';
import { motif } from './festival-motifs';

export { festivals, motif };

type Phase = 'before' | 'during' | 'after';

export function FestivalIcon({ id, size = 24 }: { id: FestivalId; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const c = ref.current?.getContext('2d');
    if (!c) return;
    c.clearRect(0, 0, 24, 24);
    motif(c, id, 12, 24);
  }, [id]);
  return <canvas width={24} height={24} ref={ref} style={{ width: size, height: size, imageRendering: 'pixelated' }} />;
}

interface SceneProps {
  id: FestivalId;
  phase: Phase;
  mask: number;
  still: boolean;
}

export function FestivalScene({ id, phase, mask, still }: SceneProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const c = ref.current?.getContext('2d');
    if (!c) return;
    const draw = createPainter(c, id, phase, mask);
    const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
    let timer: number | undefined;
    let tick = 0;
    function refresh() {
      window.clearInterval(timer);
      if (document.hidden) return;
      draw(tick);
      if (!still && !reduced?.matches) {
        timer = window.setInterval(() => draw(++tick), 180);
      }
    }
    refresh();
    document.addEventListener('visibilitychange', refresh);
    reduced?.addEventListener('change', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      reduced?.removeEventListener('change', refresh);
    };
  }, [id, phase, mask, still]);

  const { name, story, surprise, memory, options } = festivals[id];
  const added = options.filter((_, i) => mask & (1 << i));
  const description =
    phase === 'before'
      ? 'กล่องของขวัญมาถึงบ้านแล้ว'
      : phase === 'after'
        ? added.length === 3
          ? `ของที่ระลึก ${memory}`
          : 'ห้องกลับมาเงียบอีกครั้ง'
        : added.length === 3
          ? surprise
          : added.length
            ? `${story} · ${added.join(' · ')}`
            : story;
  return (
    <canvas
      width={320}
      height={192}
      ref={ref}
      role="img"
      aria-label={`${name} · ${description}`}
      style={{ display: 'block', width: '100%', height: 'auto', imageRendering: 'pixelated' }}
    />
  );
}

// The 320 × 192 vignette is independent of the house canvas and never uses its map or avatar state.
function createPainter(c: CanvasRenderingContext2D, id: FestivalId, phase: Phase, mask: number) {
  const colors = festivals[id].colors;
  const items = ([0, 1, 2] as const).filter((i) => mask & (1 << i));
  const during = phase === 'during';
  const complete = during && items.length === 3;
  const dusk = ['xmas', 'loy', 'newyear', 'lunar', 'stars', 'games', 'halloween', 'moon'].includes(id);
  const rect = (x: number, y: number, w: number, h: number, color: string | CanvasGradient) => {
    c.fillStyle = color;
    c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };
  const dot = (x: number, y: number, color: string) => rect(x, y, 1, 1, color);
  const ink = '#382837',
    wood = '#8a4c40',
    edge = '#573440',
    gold = '#ffc86c',
    paper = '#ffe6b4',
    cream = '#fff8da';
  function line(x: number, y: number, u: number, v: number, col: string, w = 1) {
    const n = Math.max(Math.abs(u - x), Math.abs(v - y), 1);
    for (let i = 0; i <= n; i++) rect(x + (i * (u - x)) / n, y + (i * (v - y)) / n, w, w, col);
  }
  function oval(x: number, y: number, w: number, h: number, col: string) {
    for (let j = -h; j <= h; j++) {
      const l = Math.round(w * Math.sqrt(1 - (j * j) / (h * h)));
      rect(x - l, y + j, l * 2 + 1, 1, col);
    }
  }
  function panel(x: number, y: number, w: number, h: number, fill: string, bd = ink, top?: string) {
    rect(x + 2, y, w - 4, h, bd);
    rect(x, y + 2, w, h - 4, bd);
    rect(x + 1, y + 1, w - 2, h - 2, bd);
    rect(x + 2, y + 2, w - 4, h - 4, fill);
    if (top) rect(x + 2, y + 2, w - 4, 2, top);
  }
  function shine(x: number, y: number, k = 2, col = cream) {
    rect(x - k, y, k * 2 + 1, 1, col);
    rect(x, y - k, 1, k * 2 + 1, col);
    dot(x, y, 'white');
  }
  function glow(x: number, y: number, rad: number, col: string) {
    const g = c.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, `${col}99`);
    g.addColorStop(1, `${col}00`);
    rect(x - rad, y - rad, rad * 2, rad * 2, g);
  }
  function shadow(x: number, y: number, w = 12, h = 3) {
    oval(x, y, w, h, '#34172947');
  }
  function stripe(x: number, y: number, w: number, h: number, a: string, b: string) {
    rect(x, y, w, h, a);
    rect(x, y, w, 2, b);
    rect(x, y + h - 2, w, 2, edge);
  }
  function box(x: number, y: number, w: number, h: number, a: string, b: string) {
    panel(x, y, w, h, a, ink, b);
    rect(x - 1, y + 3, w + 2, 2, ink);
    rect(x + Math.floor(w / 2) - 1, y + 1, 3, h - 2, b);
    line(x + w / 2, y, x + w / 2 - 3, y - 3, b, 2);
    line(x + w / 2, y, x + w / 2 + 3, y - 3, b, 2);
  }
  function human(x: number, y: number, hair: string, shirt: string, dir: number, tick: number, hat: boolean) {
    const blink = tick % 8 === 3;
    shadow(x, y, 10, 2);
    for (const k of [-7, 1]) {
      rect(x + k, y - 7, 6, 7, ink);
      rect(x + k + 1, y - 7, 4, 4, '#535077');
      rect(x + k + 1, y - 2, 5, 1, cream);
    }
    panel(x - 9, y - 18, 18, 13, shirt, ink, cream);
    rect(x - 7, y - 9, 14, 2, '#54284140');
    for (const k of [-11, 7]) {
      rect(x + k, y - 15, 5, 9, ink);
      rect(x + k + 1, y - 14, 3, 5, shirt);
      rect(x + k + 1, y - 9, 3, 2, '#ffc89f');
    }
    const a = x + dir;
    panel(a - 11, y - 34, 22, 19, hair, ink);
    rect(a - 7, y - 35, 14, 2, ink);
    rect(a - 7, y - 33, 14, 2, hair);
    rect(a - 7, y - 27, 15, 10, '#ec976d');
    rect(a - 7, y - 26, 15, 8, '#ffce98');
    rect(a - 5, y - 18, 11, 2, '#faaf7b');
    rect(a - 8, y - 29, 16, 3, hair);
    rect(a - 7, y - 27, 4, 3, hair);
    rect(a - 4, y - 27, 5, 1, hair);
    rect(a + 5, y - 28, 5, 3, hair);
    for (const k of [-4, 3]) {
      rect(a + dir + k, y - 24, 2, blink ? 1 : 3, ink);
      rect(a + k - 1, y - 20, 3, 1, '#ec8070');
    }
    rect(a + dir - 1, y - 20, 2, 1, edge);
    rect(a - 7, y - 32, 6, 1, '#ffffff40');
    if (hat) {
      rect(x - 11, y - 32, 22, 3, cream);
      rect(x - 8, y - 37, 17, 5, '#cf4042');
      rect(x - 6, y - 40, 11, 4, '#ee6251');
      rect(x - 3, y - 42, 10, 3, '#ee6251');
      oval(x + 8, y - 40, 3, 3, cream);
    }
  }

  function contributions(tick: number) {
    if (!items.length) return;
    const [a, , , k, o, f] = colors;

    for (const i of items) {
      const x = 140 + 14 * i,
        y = 139,
        col = [f, o, '#82dab0'][i]!;
      switch (id) {
        case 'xmas': {
          const u = [214, 227, 207][i]!,
            v = [97, 115, 123][i]!;
          glow(u, v, 8, col);
          if (i === 0) {
            shine(u, v, 4, f);
            rect(u - 1, v - 1, 3, 3, cream);
          }
          if (i === 1) {
            rect(u - 2, v - 2, 4, 6, o);
            rect(u - 3, v - 3, 5, 2, cream);
            rect(u - 4, v + 1, 5, 3, o);
          }
          if (i === 2) {
            rect(u - 4, v - 2, 3, 5, '#f64256');
            rect(u + 1, v - 2, 3, 5, '#f64256');
            rect(u - 1, v, 2, 2, f);
          }
          break;
        }
        case 'songkran':
          for (let j = 0; j < 5; j++) {
            const l = [cream, '#f9688b', '#f5b123'][i]!;
            oval(208 + 9 * i + Math.cos(1.26 * j) * 2, 106 + (i % 2) * 2 + Math.sin(1.26 * j) * 2, 1, 1, l);
            dot(208 + 9 * i, 106 + (i % 2) * 2, gold);
          }
          break;
        case 'lunar':
          oval(x, y - 2, 4, 3, ['#ff7d23', cream, '#729464'][i]!);
          rect(x - 1, y - 6, 2, 2, k);
          rect(x - 2, y - 3, 2, 1, paper);
          break;
        case 'moon':
          panel(x - 5, y - 6, 11, 9, '#dc8342', wood, gold);
          shine(x, y - 2, 2, ['#fff2b2', '#67373a', '#eeb862'][i]!);
          break;
        case 'love':
          panel(x - 6, y - 6, 13, 9, cream, wood);
          line(x - 5, y - 5, x, y - 2, o);
          line(x, y - 2, x + 5, y - 5, o);
          rect(x - 1, y - 3, 3, 3, '#ce3558');
          break;
        case 'rain': {
          const u = 128 + 26 * i;
          oval(u, 53, 11, 10, '#ffffff45');
          if (i === 0) {
            oval(u, 55, 4, 5, cream);
            line(u, 46, u, 54, cream, 2);
          }
          if (i === 1) {
            dot(u - 3, 50, cream);
            dot(u + 3, 50, cream);
            line(u - 4, 54, u - 2, 57, cream);
            rect(u - 2, 57, 5, 1, cream);
            line(u + 2, 57, u + 4, 54, cream);
          }
          if (i === 2) {
            line(u - 4, 58, u + 3, 49, cream, 2);
            rect(u - 4, 50, 4, 3, cream);
            rect(u + 1, 54, 4, 3, cream);
          }
          break;
        }
        case 'stars':
          shine(127 + 26 * i, 50 + (i % 2) * 10, 3, col);
          break;
        case 'games':
          panel(x - 5, y - 10, 11, 13, a, ink, col);
          rect(x - 2, y - 5, 5, 4, col);
          break;
        case 'pride':
          for (let j = 0; j < 7; j++) line(91 + i * 38 + j, 24, 115 + i * 38 + j, 165, `${[o, f, '#61e5bc'][i]!}51`);
          break;
        case 'cat':
          if (i === 1) {
            panel(274, 153, 27, 16, '#b67551', ink, '#d79b65');
            rect(272, 152, 31, 3, '#ffc279');
            rect(285, 155, 4, 11, paper);
          } else panel(i ? 240 : 63, 150, 22, 11, i ? o : f, edge, cream);
          break;
        case 'garden':
          rect(x - 1, 128, 2, 10, '#338253');
          oval(x - 3, 132, 2, 2, '#8ad670');
          oval(x + 3, 129, 3, 2, '#61be6c');
          rect(x - 4, 136, 9, 6, '#b9613c');
          rect(x - 5, 136, 11, 2, gold);
          if (i === 1) oval(x, 126, 4, 4, '#ffdf72');
          break;
        case 'birthday':
          if (i === 0) {
            oval(210, 101, 3, 3, '#dc3351');
            rect(209, 97, 3, 2, '#57aa44');
          }
          if (i === 1) {
            rect(221, 96, 2, 8, '#fff0b3');
            glow(222, 94, 8, gold);
            rect(221, 92, 2, 4, gold);
          }
          if (i === 2) for (let j = 0; j < 5; j++) oval(205 + j * 6, 111, 2, 2, cream);
          break;
        case 'loy': {
          const u = 98 + ((i * 43 + tick) % 105);
          rect(u - 7, 86, 15, 3, ['#ff85ad', '#7ec68c', '#bb8adf'][i]!);
          rect(u - 5, 89, 11, 2, '#488a69');
          rect(u, 79, 2, 7, cream);
          glow(u, 79, 8, f);
          break;
        }
        case 'beach': {
          const u = 121 + i * 20;
          panel(u - 5, 86, 11, 11, '#e5af68', wood, paper);
          rect(u, 77, 1, 9, ink);
          rect(u + 1, 77, 6, 4, col);
          break;
        }
        default:
          oval(x, y - 3, 4, 4, edge);
          oval(x, y - 4, 3, 3, col);
          dot(x - 1, y - 5, cream);
          if (id === 'newyear') shine(x - 10, 48 + (i % 2) * 11, 4, [gold, '#84e5ff', '#ff709c'][i]!);
          if (id === 'halloween') rect(x - 1, y - 1, 2, 4, cream);
      }
    }
    if (complete && id === 'cat') motif(c, 'cat', 287, 160, 1);
  }

  function windowScene(tick: number) {
    const [a, b, z, , o, f] = colors;
    c.save();
    c.beginPath();
    c.rect(80, 16, 160, 85);
    c.clip();
    const g = c.createLinearGradient(0, 16, 0, 97);
    g.addColorStop(0, a);
    g.addColorStop(0.69, b);
    g.addColorStop(1, z);
    rect(78, 13, 166, 89, g);
    for (let i = 0; i < 18; i++) {
      const x = 80 + ((i * 173) % 157),
        y = 18 + ((i * 53) % 42);
      if (dusk) {
        if ((i + tick) % 8 === 1) shine(x, y, 1);
        else dot(x, y, '#ffedca');
      } else if (i % 3 === 0) {
        for (let k = 0; k < 4; k++) oval(x + 5 * k, y - (k === 2 ? 2 : 0), 6, 2 + (k % 2), '#ffffff50');
      }
    }
    const sun = id === 'moon' || id === 'loy' ? 13 : 8;
    glow(196, 42, 27, '#ffefac');
    oval(196, 42, sun, sun, dusk ? '#fff3b0' : '#fffac7');
    if (id === 'moon') {
      oval(197, 44, 5, 5, '#d0a77b');
      oval(194, 38, 2, 5, '#d0a77b');
      oval(199, 37, 2, 5, '#d0a77b');
      if (complete) {
        rect(190, 43 - (tick % 4), 3, 2, ink);
        dot(195, 43, ink);
        dot(199, 43, ink);
      }
    }
    for (let j = 0; j < 2; j++)
      for (let i = 76; i < 245; i++) {
        const y = 66 + 10 * j + 5 * Math.sin(i / 17 + j) + 7 * Math.cos(i / 24 - 5 * j);
        rect(i, y, 1, 104 - y, dusk ? [b, '#3c4761'][j]! : ['#70a690', '#397f78'][j]!);
      }
    if (id === 'beach' || id === 'loy') {
      rect(80, 69, 160, 35, id === 'beach' ? '#42bcbf' : '#1c4563');
      for (let i = 0; i < 38; i++) rect(80 + ((i * 31 + tick) % 160), 71 + ((i * 7) % 29), (i % 6) + 2, 1, '#ffffff65');
      for (let i = 0; i < 13; i++) rect(194 + Math.sin(i * 7 + tick) * 4, 70 + i * 2, 4 + i / 3, 1, '#ffe39aaa');
      if (id === 'loy')
        for (let j = 0; j < (complete ? 6 : 2); j++) {
          const x = 84 + ((tick * 2 + j * 49) % 148),
            y = 78 + (j % 3) * 7;
          rect(x - 4, y, 9, 2, '#78ae67');
          rect(x - 2, y - 2, 5, 2, '#fc8998');
          rect(x, y - 5, 1, 3, cream);
          glow(x, y - 5, 7, f);
        }
      else {
        rect(80, 94, 160, 8, '#f5d698');
        if (complete) {
          oval(185, 95, 5, 3, '#d35735');
          for (const q of [-1, 1]) {
            dot(185 + q * 2, 93, ink);
            rect(184 + q * 6, 91, 3, 3, '#ff815b');
          }
        }
      }
    } else
      for (let i = 0; i < 8; i++) {
        const x = 74 + i * 23,
          y = 74 + ((i * 13) % 14);
        rect(x, y, 20, 26, dusk ? '#343653' : '#eea268');
        rect(x + 15, y, 5, 26, dusk ? '#282c4d' : '#ce7255');
        rect(x + 11, y - 13, 3, 8, ink);
        for (let j = 0; j < 10; j++)
          rect(x - 3 + j, y - j, 26 - 2 * j, 2, id === 'xmas' && j % 10 > 6 ? '#f4f1fa' : dusk ? '#282743' : '#b75a45');
        for (let v = 0; v < 3; v++) rect(x + 2 + 5 * v, y + 3, 3, 5, dusk ? gold : '#74a5a6');
        if (id === 'lunar' && complete) {
          const lit = (tick + 8 - i) % 8;
          rect(x + 7, y - 4, 4, 5, '#e44d39');
          rect(x + 8, y + 1, 2, 3, gold);
          glow(x + 9, y - 2, Math.max(6, 16 - lit * 2), f);
        }
      }
    if (complete && ['pride', 'songkran', 'rain'].includes(id))
      for (let i = 0; i < 7; i++)
        for (let u = 0; u <= 150; u++) {
          const ang = (u * Math.PI) / 150;
          rect(
            159 + Math.cos(ang) * (57 - i * 3),
            80 - Math.sin(ang) * (57 - i * 3),
            3,
            3,
            ['#ee6162', '#fd9e4a', '#ffdd70', '#5ad687', '#5eb2ed', '#a078da', '#e899d9'][i]!,
          );
        }
    if (id === 'newyear' || id === 'stars' || id === 'games') {
      if (id === 'stars') {
        const pts: [number, number][] = [
          [115, 55],
          [115, 42],
          [131, 29],
          [147, 42],
          [147, 55],
          [115, 55],
        ];
        pts.forEach(([x, y], i) => {
          if (i > 0 && complete) line(x, y, ...pts[i - 1]!, gold);
          shine(x, y, 2);
        });
      } else if (id === 'games') {
        if (complete) motif(c, 'games', 137, 60, 1);
      } else
        for (let i = 0; i < (complete ? 4 : 1); i++) {
          const x = [131, 172, 211, 108][i]!,
            y = [40, 54, 47, 60][i]!,
            s = 6 + ((tick + i * 2) % 7);
          for (let j = 0; j < 12; j++) {
            const a = (j * Math.PI) / 6;
            line(
              x + Math.sin(a) * s * 0.62,
              y + Math.cos(a) * s * 0.62,
              x + Math.sin(a) * s,
              y + Math.cos(a) * s,
              [f, '#95e6ff', o, cream][i]!,
            );
          }
          shine(x, y);
        }
    }
    if (id === 'xmas' && complete) {
      const x = 190 - ((tick * 3) % 68);
      for (let i = 0; i < 4; i++) {
        panel(x + i * 15, 63, 15, 9, i % 2 ? '#df5140' : '#318678', ink, gold);
        rect(x + 4 + i * 15, 65, 6, 3, cream);
        oval(x + 3 + i * 15, 72, 2, 2, ink);
      }
      rect(x, 59, 4, 5, edge);
      rect(x + 1, 55, 3, 2, cream);
    }
    if (id === 'halloween') {
      const x = 126 + Math.sin(tick / 7) * 9;
      oval(x, 56, 8, 10, '#efe5ec');
      rect(x - 8, 55, 17, 11, '#efe5ec');
      rect(x - 4, 54, 2, 4, ink);
      rect(x + 3, 54, 2, 4, ink);
      if (complete) motif(c, 'cat', x, 72, 1);
    }
    if (id === 'birthday' && complete)
      for (let i = 0; i < 6; i++) {
        const x = 99 + 24 * i,
          y = 84 - ((9 * i + 2 * tick) % 60);
        rect(x, y, 1, 17, cream);
        oval(x, y, 5, 7, [o, f, b][i % 3]!);
        rect(x - 2, y - 5, 2, 3, cream);
      }
    for (let i = 0; i < 58; i++) {
      const x = 80 + ((i * 71 + Math.sin((tick + i) / 4) * 3 + 160) % 160),
        y = 16 + ((i * 113 + tick * (1 + (i % 3))) % 82);
      if (id === 'xmas') {
        if (i % 14 === 0) shine(x, y, 2);
        else rect(x, y, (i % 2) + 1, (i % 2) + 1, cream);
      }
      if (id === 'rain' && !complete) line(x, y, x - 2, y + 6, '#d5f5ff88');
      if (id === 'songkran' && i % 4 === 0) oval(x, y, 1, 2, '#dcffffbb');
      if (['garden', 'love', 'cat'].includes(id) && i % 6 === 0) {
        if (id === 'cat') {
          rect(x, y, 3, 2, cream);
          dot(x - 1, y - 2, cream);
          dot(x + 1, y - 3, cream);
          dot(x + 3, y - 2, cream);
        } else if (id === 'love') {
          rect(x, y, 4, 2, '#ff6083');
          rect(x + 1, y + 2, 2, 1, '#ff6083');
          dot(x, y - 1, '#ff6083');
          dot(x + 3, y - 1, '#ff6083');
        } else line(x, y, x + 2, y + 2, i % 4 ? '#308a57' : '#ffde7c', 2);
      }
    }
    c.restore();
  }

  return function draw(tick: number) {
    const [, b, , k, o, f] = colors;
    const wall = dusk ? '#c78c76' : '#ffdeb0';
    rect(0, 0, 320, 192, wall);
    for (let i = 0; i < 320; i += 9) {
      rect(i, 0, 3, 110, '#ffefca1f');
      for (let y = 11 + (i % 2) * 6; y < 108; y += 12) shine(i, y, 1, '#7e443b29');
    }
    rect(0, 0, 320, 105, `${k}2a`);
    stripe(0, 0, 320, 9, wood, edge);
    for (const x of [0, 68, 244, 312]) {
      stripe(x, 0, 8, 112, wood, edge);
      rect(x + 1, 4, 1, 103, '#c77756');
      rect(x + 7, 5, 1, 107, edge);
    }
    stripe(0, 93, 320, 24, wood, edge);
    for (let x = 0; x < 320; x += 12) {
      rect(x, 97, 1, 17, edge);
      rect(x + 1, 97, 2, 17, '#ab6851');
    }
    rect(0, 110, 320, 5, ink);
    for (let j = 0; j < 9; j++) {
      const y = 115 + j * 9;
      rect(0, y, 320, 9, wood);
      for (let i = 0; i < 7; i++) {
        const x = i * 60 - ((j * 27) % 60);
        rect(x, y, 59, 8, ['#cf835d', '#df9166', '#d88c61', '#c67b58'][(i * 3 + j * 7) % 4]!);
        rect(x, y, 59, 1, '#fab379');
        rect(x + 5 + (j % 5), y + 4, 8, 1, '#af614843');
        rect(x + 36 - i, y + 6, 15, 1, '#8047412b');
        dot(x + 55, y + 3, wood);
      }
    }
    rect(0, 115, 320, 77, '#6d33331d');
    rect(0, 115, 320, 4, '#46233045');
    panel(75, 12, 171, 97, wood, ink, '#f0b476');
    windowScene(tick);
    for (const x of [80, 114, 203, 238]) {
      rect(x, 16, 3, 87, edge);
      rect(x + 1, 16, 1, 87, '#cd885d');
    }
    rect(78, 30, 163, 2, edge);
    rect(78, 32, 163, 1, '#eca869');
    rect(80, 17, 161, 3, '#49344763');
    for (const ix of [-1, 1]) {
      const x = ix < 0 ? 76 : 243;
      for (let i = 0; i < 85; i++) {
        const l = Math.floor(i <= 55 ? 29 * (1 - Math.sin(i * 0.028)) + 7 : 7 + (i - 55) * 0.39);
        rect(ix < 0 ? x : x - l, 16 + i, l, 1, k);
        rect(ix < 0 ? x + l - 3 : x - l, 16 + i, 2, 1, ink);
        for (const j of [0.25, 0.54, 0.78]) rect(x - Math.round(ix * l * j), 16 + i, ix * 2, 1, '#ffffff20');
      }
      rect(ix < 0 ? x - 1 : x - 11, 70, 12, 4, gold);
      rect(ix < 0 ? x - 1 : x - 11, 74, 12, 1, wood);
    }
    panel(70, 100, 181, 9, '#b96949', edge, '#ffc482');
    for (let i = 0; i < 260; i += 2) {
      const x = 30 + i,
        y = 8 + Math.sin(((i % 65) / 65) * Math.PI) * 10;
      rect(x, y, 3, 1, ink);
      if (i % 10 === 0) {
        const color = [o, f, '#a4ecd2', cream][(i / 10) % 4]!;
        rect(x, y + 1, 2, 3, edge);
        if (during) glow(x + 1, y + 5, 8, color);
        rect(x - 1, y + 3, 4, 4, color);
        dot(x, y + 3, cream);
      }
    }
    for (const y of [27, 56, 85]) {
      panel(9, y, 56, 29, '#713e38', ink, '#c77b54');
      for (let i = 0; i < 9; i++) {
        const h = 9 + ((i * 13 + y * 2) % 10),
          x = 13 + 5 * i;
        rect(x, y + 26 - h, 4, h, [o, '#ffeaa7', k, '#5e9b85', '#98779e'][(i + y) % 5]!);
        rect(x, y + 29 - h, 4, 1, '#fff5bd');
        rect(x, y + 23, 4, 1, '#482b36');
      }
      stripe(8, y + 25, 58, 5, '#a26149', '#e39a62');
    }
    panel(252, 27, 51, 47, wood, ink, '#ffcc8b');
    rect(256, 31, 43, 39, paper);
    rect(259, 34, 37, 33, `${b}55`);
    motif(c, id, 277, 62, 1);
    motif(c, 'garden', 25, 30, 1);
    for (const x of [57, 264]) {
      shadow(x, 129, 14);
      panel(x - 10, 93, 20, 35, wood, edge, '#fdc578');
      rect(x - 7, 99, 14, 11, '#cd8255');
      rect(x - 7, 112, 14, 11, '#cb794f');
      for (const y of [101, 114]) rect(x - 2, y, 4, 2, gold);
    }
    motif(c, 'garden', 260, 95, 1);
    if (id === 'lunar' && during)
      for (const x of [99, 220]) {
        motif(c, 'lunar', x, 45, 1);
        glow(x, 35, 16, f);
      }
    // Sofa, floor lamp and woven rug
    shadow(151, 155, 108, 23);
    oval(154, 154, 108, 26, ink);
    oval(154, 153, 106, 25, k);
    oval(154, 153, 98, 22, paper);
    oval(154, 153, 96, 21, o);
    oval(154, 153, 92, 20, k);
    for (let i = 0; i < 56; i++) {
      const q = (i * 2 * Math.PI) / 56;
      const x = 154 + 86 * Math.cos(q),
        y = 153 + 17 * Math.sin(q);
      rect(x, y, 3, 1, paper);
    }
    for (const x of [84, 162]) rect(x, 133, 6, 9, ink);
    shadow(126, 142, 50, 4);
    panel(77, 93, 100, 45, k, ink, '#ffffff75');
    for (let i = 0; i < 3; i++) {
      panel(82 + i * 30, 97, 31, 22, k, edge, '#ffffff57');
      rect(96 + i * 30, 105, 2, 2, ink);
      panel(82 + i * 30, 117, 31, 15, k, edge, '#ffffff59');
    }
    for (const x of [72, 165]) panel(x, 110, 14, 28, k, ink, '#ffffff82');
    panel(91, 105, 15, 13, o, edge, gold);
    panel(149, 104, 14, 14, paper, edge, cream);
    rect(59, 75, 3, 20, edge);
    rect(54, 91, 13, 3, ink);
    for (let i = 0; i < 16; i++) {
      rect(52 - i / 3, 60 + i, 16 + i * 0.67, 1, i === 0 || i === 15 ? ink : '#ffbe5c');
      rect(55 - i / 3, 61 + i, 4, 1, cream);
    }
    glow(60, 73, 32, gold);
    shadow(217, 143, 31, 5);
    if (phase === 'before') {
      box(200, 114, 32, 28, k, f);
      motif(c, id, 217, 111, 1);
    } else if (phase === 'after') {
      motif(c, 'garden', 215, 144, 2);
      if (items.length === 3) motif(c, id, 58, 59, 1);
    } else {
      if (id !== 'xmas') {
        panel(190, 132, 57, 11, k, edge, gold);
        panel(198, 123, 42, 10, o, edge, paper);
      }
      const size = id === 'xmas' ? 3 : 2;
      motif(c, id, 218, size === 3 ? 145 : 126, size);
      if (id === 'xmas') {
        box(191, 132, 16, 15, o, f);
        box(224, 134, 20, 14, f, o);
      }
      glow(218, 92, 23, f);
    }
    if (['xmas', 'newyear', 'birthday'].includes(id) && during)
      for (let i = 0; i < 3; i++) {
        const x = 273 + 8 * i,
          y = 142 + 5 * i;
        shadow(x, y + 6, 14);
        box(x - 12, y - 10, 22, 16, [k, o, wood][i]!, [f, paper, k][i]!);
      }
    if (during) human(121, 131, '#613943', o, 1, tick, id === 'xmas');
    const ty = 153;
    shadow(155, ty + 7, 33, 5);
    for (const x of [130, 176]) rect(x, ty - 4, 6, 13, ink);
    panel(121, ty - 17, 69, 21, wood, ink, '#ffca86');
    panel(121, ty - 21, 69, 19, '#efa668', ink, paper);
    rect(126, ty - 13, 59, 1, '#c27950');
    rect(126, ty - 8, 59, 1, '#c27950');
    for (const x of [130, 181]) {
      rect(x - 3, ty - 16, 6, 7, cream);
      rect(x - 2, ty - 16, 4, 2, wood);
      rect(x + 3, ty - 15, 2, 4, cream);
    }
    if (during) {
      for (let i = 0; i < 3; i++) {
        const x = 142 + i * 13;
        oval(x, 141, 6, 3, paper);
      }
    }
    human(96, 166, '#302538', '#4a85a2', 1, tick + 1, false);
    human(201, 172, '#8b4b34', '#e1ae35', -1, tick + 3, false);
    const mx =
      id === 'xmas' && complete ? 168 : id === 'cat' && complete ? 289 : id === 'songkran' && complete ? 250 : 46;
    if (!complete || id !== 'cat') {
      const yy = id === 'xmas' && complete ? 100 : 167;
      shadow(mx, yy, 12);
      motif(c, 'cat', mx, yy, 1);
    }
    if (during) contributions(tick);

    if (complete) {
      for (let i = 0; i < 16; i++) {
        const x = 65 + ((i * 37) % 191),
          y = 81 + ((i * 23 - (tick % 18) + 18) % 74);
        if (i % 3 === 0) shine(x, y, 1 + (i % 2), f);
        else rect(x, y, 2, 2, [f, o, paper][i % 3]!);
      }
      if (id === 'garden' || id === 'love')
        for (let j = 0; j < 4; j++) {
          const x = 132 + j * 24,
            y = 82 + Math.sin(tick + j) * 4;
          line(x, y, x - 3, y - 3, cream, 2);
          line(x, y, x + 3, y - 3, o, 2);
        }
      if (id === 'stars') glow(132, 48, 30, f);
    }
    for (const i of [0, 1]) {
      const x = i ? 306 : 12;
      shadow(x, 191, 25);
      motif(c, 'garden', x, 199, 2);
    }
    if (dusk) rect(0, 0, 320, 192, '#41153616');
  };
}
