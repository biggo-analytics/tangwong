import { HOUSE_THEMES, type HouseTheme } from '@tangwong/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import * as A from '../art/art.js';
import { FINISHES } from '../art/themes';
import { api, errorText } from '../lib/api';
import { toast } from '../lib/store';
import { loadRooms } from '../world/layout';

/** An independent cutaway using the same grass and tiles as the map. Browsing never repaints the live house. */
function Sample({ theme }: { theme: HouseTheme }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!;
    const g = cv.getContext('2d')!;
    const rect = A.rectFn(g);
    const { wall, floor } = FINISHES[theme];
    const paint = (img: HTMLImageElement | null) => {
      A.lawn(g, A.mulberry32(11), 0, 0, cv.width, cv.height, FINISHES[theme]);
      rect(12, 6, 96, 48, 'rgba(20,40,30,.26)');
      rect(12, 4, 96, 32, wall.flat);
      rect(12, 36, 96, 16, floor.flat);
      if (!img) return;
      for (let i = 0; i < 6; i++) {
        const x = 12 + i * 16;
        g.drawImage(img, wall.x + (i === 0 ? 0 : i === 5 ? 32 : 16), wall.y, 16, 32, x, 4, 16, 32);
        g.drawImage(img, floor.x + 16, floor.y, 16, 16, x, 36, 16, 16);
      }
    };
    paint(null);
    let atlas: HTMLImageElement | null = null;
    const repaint = () => {
      if (ref.current === cv) paint(atlas);
    };
    void loadRooms()
      .then((img) => {
        atlas = img;
        repaint();
      })
      .catch(() => {}); // flat colours still show the palette
    void A.lawnReady.then(repaint);
  }, [theme]);
  return <canvas ref={ref} width={120} height={60} />;
}

export function ThemePicker({ current, houseId, online }: { current: HouseTheme; houseId: string; online: boolean }) {
  const [draft, pick] = useState(current);
  const [busy, setBusy] = useState(false);
  // The owner's other tab or device can also change the house.
  useEffect(() => pick(current), [current]);
  const apply = async () => {
    if (busy || !online || draft === current) return;
    setBusy(true);
    try {
      await api.setHouseTheme(houseId, draft);
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <fieldset class="theme-picker" disabled={busy}>
      <legend>ธีมบ้าน</legend>
      <p>เปลี่ยนพื้นและผนังใต้ถุน สนามหญ้า และสีเมนูทั้งบ้าน ห้องที่สร้างไว้และโหมดกลางวันกลางคืนของแต่ละคนยังเหมือนเดิม</p>
      <div class="theme-grid">
        {HOUSE_THEMES.map((id) => (
          <label class={draft === id ? 'chosen' : ''} key={id}>
            <Sample theme={id} />
            <span>
              <input type="radio" name="house-theme" value={id} checked={draft === id} onChange={() => pick(id)} />
              {FINISHES[id].name}
            </span>
          </label>
        ))}
      </div>
      <div class="theme-apply">
        <span aria-live="polite">{online ? `ใช้อยู่ · ${FINISHES[current].name}` : 'รอเชื่อมต่อบ้านอีกครั้ง'}</span>
        <button
          type="button"
          class="btn primary"
          disabled={busy || !online || current === draft}
          onClick={() => void apply()}
        >
          {busy ? 'กำลังบันทึก…' : 'ใช้ธีมนี้กับทั้งบ้าน'}
        </button>
      </div>
    </fieldset>
  );
}
