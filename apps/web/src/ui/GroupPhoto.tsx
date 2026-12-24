import type { HousePhoto, PhotoScene } from '@tangwong/protocol';
import { useEffect, useRef } from 'preact/hooks';
import { sprite } from '../art/art.js';
import { drawFrame, lzImages } from '../art/lzdraw';
import { lzOf } from '../lib/look-lz';
import { ensurePerson } from '../world/people';

export const photoScenes = { park: 'สวนหน้าบ้าน', sea: 'ริมทะเล', night: 'คืนดาวตก', bloom: 'สวนดอกไม้' } as const;
const palettes = {
  park: ['#96d5ee', '#d3edf9', '#658961', '#9acd74', '#faf1ab'],
  sea: ['#86c9f4', '#ffc487', '#42a6c2', '#ffdf9d', '#fff2a7'],
  night: ['#242957', '#535f9f', '#313560', '#5b6491', '#f3e7ac'],
  bloom: ['#f6a8c4', '#f9dedb', '#9c5478', '#b0c580', '#ffe5c9'],
};
function backdrop(g: CanvasRenderingContext2D, scene: PhotoScene) {
  const [top, sky, hills, grass, sun] = palettes[scene] as [string, string, string, string, string];
  const box = (x: number, y: number, w: number, h: number, color: string) => {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  };
  box(0, 0, 240, 96, top);
  box(0, 28, 240, 37, sky);
  for (let i = 0; i < 10; i++) {
    const radius = Math.round(Math.sqrt(100 - i * i));
    box(187 - radius, 24 - i, radius * 2, 2 * i + 1, sun);
  }
  if (scene === 'night') {
    for (let i = 0; i < 45; i++) box((i * 43) % 238, (i * 19) % 28, 1, 1, '#f7eddf');
    for (let i = 0; i < 16; i++) box(52 - i, 8 + Math.floor(i / 2), 2, 1, '#fed3b2');
  } else {
    for (const x of [10, 75, 132, 208]) {
      const y = 10 + (x % 17);
      box(x, y, 25, 4, '#ffffffb0');
      box(x + 6, y - 3, 12, 3, '#ffffffb0');
    }
  }
  for (let i = 0; i < 60; i++) {
    const y = scene === 'sea' ? 44 : 44 + Math.round(6 * Math.cos(i * 0.35));
    box(i * 4, y, 4, 68 - y, hills);
  }
  if (scene === 'sea') {
    for (let i = 0; i < 25; i++) box((i * 73) % 240, 45 + (i % 19), 8, 1, '#e8fdff');
    box(0, 65, 240, 3, '#d2f2fa');
  }
  box(0, 68, 240, 28, grass);
  for (let i = 0; i < 48; i++) box((i * 13) % 240, 69 + ((i * 17) % 26), 3, 1, '#ffffff55');
  for (const x of [10, 224]) {
    box(x, 36, 5, 36, '#86543d');
    for (let i = 0; i < 8; i++) {
      const n = Math.round(Math.sqrt(64 - i * i)) * 2;
      box(
        x + 2 - n,
        35 - i * 2,
        n * 2,
        4 * i + 2,
        scene === 'bloom' ? '#e8789f' : scene === 'night' ? '#25365e' : '#4a965c',
      );
    }
    for (let i = 0; i < 11; i++)
      box(x - 8 + ((i * 7) % 20), 24 + ((i * 3) % 20), 3, 2, scene === 'bloom' ? '#ffe5de' : '#ffffff33');
  }
  if (scene === 'bloom')
    for (let i = 0; i < 55; i++) box((23 * i) % 240, 86 + ((i * 13) % 11), 3, 2, i % 2 ? '#d84f82' : '#ffe0ed');
}

/** The saved identities and looks are opt-in. No real camera, uploaded image or private chat is captured. */
export function GroupPhoto({ photo }: { photo: Pick<HousePhoto, 'scene' | 'people'> }) {
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = cv.current?.getContext('2d');
    if (!g) return;
    g.imageSmoothingEnabled = false;
    let active = true;
    backdrop(g, photo.scene);
    const draw = async () => {
      const people = await Promise.all(
        photo.people.map(async (p) => ({ p, images: await lzImages(lzOf(p.look, p.uid)) })),
      );
      if (!active) return;
      people.forEach(({ p, images }, i) => {
        const x = 112 + (2 * i - people.length + 1) * 10;
        const y = p.pose === 'jump' ? 38 : 48;
        g.fillStyle = '#1e203840';
        g.fillRect(x + 1, 79, 14, 2);
        const side = p.pose === 'right' ? 0 : p.pose === 'left' ? 2 : 3;
        if (images.length) {
          const [col, row] = p.pose === 'sit' ? [0, 4] : p.pose === 'jump' ? [20, 2] : [side, 0];
          drawFrame(g, images, col!, row!, x, y);
        } else {
          const pid = ensurePerson(`photo-${i}`, '', { ...p.look, lz: undefined });
          const dir = p.pose === 'left' || p.pose === 'right' ? p.pose : 'down';
          const person = sprite(pid, dir, p.pose === 'jump' ? 1 : 0, p.pose === 'sit');
          g.drawImage(person, x - 1, y + 32 - person.height);
        }
      });
    };
    void draw();
    return () => {
      active = false;
    };
  }, [photo.scene, photo.people]);
  return (
    <figure class="social-photo">
      <canvas
        role="img"
        aria-label={`รูปหมู่ที่${photoScenes[photo.scene]} ${photo.people.map((p) => p.name).join(' ')}`}
        ref={cv}
        width={240}
        height={96}
      />
      <figcaption>{photo.people.map((p) => p.name).join(' · ')}</figcaption>
    </figure>
  );
}
