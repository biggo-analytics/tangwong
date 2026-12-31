import {
  LAYOUT_REASON_TH,
  type LayoutReason,
  MAX_CORRIDORS,
  MAX_DECOR,
  MAX_LAND_TILES,
  MAX_ROOMS,
  MAX_WALLS,
  type MapVersion,
  type Member,
  type Plan,
  PREFABS,
  type Prefab,
  planBounds,
  planById,
  planRoom,
  plansOf,
  plateText,
  ROOM_NAME_MAX,
  roomFloor,
  UNDO_MS,
} from '@tangwong/protocol';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { lazyOf } from '../lib/lazy';
import { markStale } from '../lib/stale-build';
import { toast } from '../lib/store';
import type { BuildTool, World } from '../world/engine';
import { floorStyle, loadRooms, ROOMS_CATALOG, ROOMS_CREDIT, wallStyle } from '../world/layout';
import { prefabArt, prefabArtReady } from '../world/prefab-art';
import { Icon } from './common';

/** How long the "เลิกลบ" bar stays on screen. The card of the ลบ tool offers the room for as long as the house keeps it. */
const UNDO_BAR_MS = 30_000;
/** The list in that card, fetched when the house has a deleted room, with the words for one that cannot come back. */
const goneRooms = () => import('./GoneRooms');
const GoneRooms = lazyOf(() => goneRooms().then((m) => m.GoneRooms), null);
/** What is asked before a room goes, wherever that is. */
const askDelete = (name: string) =>
  `ลบห้อง “${name}” พร้อมของข้างในไหม? ทางเดินยังอยู่ กู้คืนได้ภายใน ${UNDO_MS / 3_600_000} ชม. ที่เครื่องมือ “ลบ”`;

/** Small pixel icons (16 × 16) with the auto outline (#343246), drawn into a canvas shown at 28 px. */
const ICON_OUTLINE = '#343246';
type Paint = (R: (x: number, y: number, w: number, h: number, c: string) => void) => void;
const ICONS: Record<BuildTool, Paint> = {
  hand: (R) => {
    R(5, 6, 6, 8, '#f2c9a0');
    R(5, 3, 1, 4, '#f2c9a0');
    R(7, 2, 1, 5, '#f2c9a0');
    R(9, 2, 1, 5, '#f2c9a0');
    R(11, 4, 1, 5, '#f2c9a0');
    R(3, 8, 2, 3, '#f2c9a0');
    R(5, 13, 6, 1, '#d9a57a');
  },
  land: (R) => {
    R(1, 9, 14, 6, '#3d8c4f');
    R(1, 9, 14, 1, '#56ad3c');
    R(3, 11, 1, 2, '#2f7947');
    R(9, 12, 1, 2, '#2f7947');
    R(7, 3, 1, 6, '#6a4a30');
    R(5, 4, 5, 3, '#8ebb46');
    R(6, 3, 3, 1, '#8ebb46');
  },
  room: (R) => {
    R(2, 3, 12, 4, '#f3ece0');
    R(2, 3, 12, 1, '#c9c0ad');
    R(2, 7, 12, 7, '#b08a4a');
    R(2, 7, 1, 7, '#f3ece0');
    R(13, 7, 1, 7, '#f3ece0');
    R(6, 12, 4, 2, '#5a3a20');
  },
  prefab: (R) => {
    // a little room with a desk and a chair already in it
    R(2, 3, 12, 3, '#f3ece0');
    R(2, 3, 12, 1, '#c9c0ad');
    R(2, 6, 12, 8, '#9aa0b5');
    R(2, 6, 1, 8, '#f3ece0');
    R(13, 6, 1, 8, '#f3ece0');
    R(4, 7, 6, 3, '#b08a4a');
    R(4, 9, 6, 1, '#8c6a50');
    R(6, 11, 3, 2, '#e0803a');
    R(11, 11, 2, 2, '#3d8c4f');
  },
  corridor: (R) => {
    R(1, 6, 14, 4, '#c9a36c');
    R(3, 7, 2, 1, '#8c6a50');
    R(8, 8, 2, 1, '#8c6a50');
    R(12, 7, 2, 1, '#8c6a50');
    R(1, 5, 14, 1, '#2f7947');
    R(1, 10, 14, 1, '#2f7947');
  },
  edit: (R) => {
    R(3, 3, 10, 10, '#f3ece0');
    R(5, 5, 6, 6, '#b08a4a');
    R(1, 7, 2, 2, '#f2c94c');
    R(13, 7, 2, 2, '#f2c94c');
    R(7, 1, 2, 2, '#f2c94c');
    R(7, 13, 2, 2, '#f2c94c');
  },
  move: (R) => {
    R(2, 5, 8, 8, '#f3ece0');
    R(4, 8, 4, 4, '#b08a4a');
    R(8, 2, 6, 2, '#4a4fe0');
    R(12, 2, 2, 6, '#4a4fe0');
    R(10, 6, 2, 2, '#4a4fe0');
  },
  door: (R) => {
    R(2, 2, 12, 12, '#f3ece0');
    R(5, 5, 6, 9, '#8c5a32');
    R(5, 5, 6, 1, '#6a4020');
    R(9, 9, 1, 2, '#f2c94c');
  },
  wall: (R) => {
    // a wall seen from the front: white cap, face, shadow; with a short upright piece at the end
    R(1, 4, 14, 3, '#f8f8f8');
    R(1, 7, 14, 4, '#e6dccb');
    R(1, 10, 14, 1, '#c3b7a2');
    R(11, 7, 4, 8, '#e6dccb');
    R(11, 11, 4, 1, '#c3b7a2');
  },
  del: (R) => {
    R(4, 5, 8, 9, '#c8c8cc');
    R(3, 3, 10, 2, '#9aa0b5');
    R(7, 2, 2, 1, '#9aa0b5');
    R(6, 7, 1, 5, '#7a7f95');
    R(9, 7, 1, 5, '#7a7f95');
  },
};

/** One tool's icon: painted once into a 16 × 16 canvas and scaled up without smoothing. */
function ToolIcon({ tool }: { tool: BuildTool }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = ref.current?.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, 16, 16);
    ICONS[tool]((x, y, w, h, c) => {
      g.fillStyle = c;
      g.fillRect(x, y, w, h);
    });
    // outline: every empty pixel next to a filled one
    const d = g.getImageData(0, 0, 16, 16).data;
    const on = (x: number, y: number) => x >= 0 && y >= 0 && x < 16 && y < 16 && d[(y * 16 + x) * 4 + 3]! > 0;
    g.fillStyle = ICON_OUTLINE;
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++)
        if (!on(x, y) && (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1))) g.fillRect(x, y, 1, 1);
  }, [tool]);
  return (
    <span aria-hidden="true" class="build-ico">
      <canvas ref={ref} width={16} height={16} />
    </span>
  );
}

/** The ที่ดิน tool's modes: a stroke icon each, so the picker stays the same size in light and dark (colour from currentColor). */
const LAND_MODES: { id: 'brush' | 'box' | 'erase'; label: string; icon: ComponentChildren }[] = [
  {
    id: 'brush',
    label: 'ทาที่ดิน',
    icon: (
      <g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
        <path d="M13.5 3.5l3 3-7 7-3-3z" />
        <path d="M6.5 10.5c-2 0-3 1.5-3 3.5 0 1 0 2-1 2.5 2.5.5 5.5 0 5.5-3" />
      </g>
    ),
  },
  {
    id: 'box',
    label: 'ลากเป็นกรอบ',
    icon: (
      <g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
        <path d="M3.5 3.5h13v13h-13z" stroke-dasharray="3 2" />
        <path d="M8 12l4-4M9 8h3v3" />
      </g>
    ),
  },
  {
    id: 'erase',
    label: 'ลบที่ดิน',
    icon: (
      <g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
        <path d="M11.5 3.5l5 5-7 7H5.5l-2-2z" />
        <path d="M7 7l5 5M9.5 15.5h7" />
      </g>
    ),
  },
];

const TOOLS: { id: BuildTool; label: string; sub: string; hint: string; touch: string }[] = [
  {
    id: 'hand',
    label: 'เลื่อนดูแผนที่',
    sub: 'ลากพื้นเพื่อดูรอบ ๆ',
    hint: 'ลากพื้นที่เพื่อเลื่อนแผนที่ · ลูกศรหรือ WASD ก็เลื่อนได้',
    touch: 'ลากเพื่อเลื่อนแผนที่',
  },
  {
    id: 'land',
    label: 'เพิ่มที่ดิน',
    sub: 'ลากกรอบติดกับที่ดินเดิม',
    hint: 'ลากกรอบให้ติดขอบที่ดินเดิม อย่างน้อย 2×2 ช่อง หรือคลิกเพื่อวางขนาด 8×8',
    touch: 'ลากกรอบที่ดินด้วยนิ้วเดียว หรือแตะเพื่อวางขนาด 8×8 · ใช้สองนิ้วเลื่อนแผนที่',
  },
  {
    id: 'room',
    label: 'สร้างห้อง',
    sub: 'ลากกรอบบนที่ดิน ผนังขึ้นเอง',
    hint: 'ลากกรอบห้องรวมผนังบนที่ดินใหม่ หรือคลิกเพื่อใช้ขนาดมาตรฐาน',
    touch: 'ใช้นิ้วเดียวลากกรอบห้อง หรือแตะเฉย ๆ · สองนิ้วเลื่อนแผนที่',
  },
  {
    id: 'prefab',
    label: 'ห้องพร้อมใช้',
    sub: 'ห้อง ผนัง พื้น และของแต่ง วางทีเดียว',
    hint: 'เลือกห้องพร้อมใช้แล้วชี้หรือคลิกบนที่ดินใหม่ กรอบเขียวกดยืนยันได้ กรอบแดงจะแจ้งสาเหตุ ย้ายหรือลบของได้ภายหลัง',
    touch: 'เลือกห้องพร้อมใช้ แตะบนที่ดินใหม่ ลากเพื่อขยับ กรอบเขียวกดยืนยันได้ · ใช้สองนิ้วเลื่อนแผนที่',
  },
  {
    id: 'edit',
    label: 'ปรับห้อง',
    sub: 'ลากขอบห้อง เปลี่ยนชื่อ พื้น ผนัง',
    hint: 'เลือกห้องแล้วลากที่จับกลางขอบด้านใดก็ได้เพื่อปรับขนาด',
    touch: 'แตะห้อง แล้วใช้นิ้วเดียวลากที่จับกลางขอบเพื่อขยาย / ย่อ',
  },
  {
    id: 'move',
    label: 'ย้ายห้อง',
    sub: 'ลากทั้งห้อง ของข้างในไปด้วย',
    hint: 'ลากห้องเพื่อย้ายพร้อมของในห้อง ทางเดินอยู่ที่เดิม',
    touch: 'ใช้นิ้วเดียวลากห้องพร้อมของข้างใน · ใช้สองนิ้วเลื่อนแผนที่',
  },
  {
    id: 'corridor',
    label: 'ทางเดิน',
    sub: 'ลากเส้นตรง ชนผนังแล้วมีประตู',
    hint: 'ลากเป็นเส้นตรง กว้าง 2 ช่อง ชนผนังห้องแล้วเปิดประตูให้เอง',
    touch: 'ใช้นิ้วเดียวลากเป็นเส้นตรง · สองนิ้วเลื่อนแผนที่',
  },
  {
    id: 'door',
    label: 'ประตู',
    sub: 'แตะผนังเพื่อเปิด / ปิดประตู',
    hint: 'คลิกผนังเพื่อเปิดประตู 2 ช่อง คลิกซ้ำเพื่อปิดประตูที่เปิดเอง',
    touch: 'แตะผนังเพื่อเปิดประตู แตะซ้ำเพื่อปิดประตูที่เปิดเอง',
  },
  {
    id: 'wall',
    label: 'กำแพง',
    sub: 'ลากเส้นกั้นห้อง ต่อเป็นตัว L / T ได้',
    hint: 'ลากเส้นตรงบนพื้นห้อง 2–24 ช่อง แล้วกดยืนยัน ต่อเป็นรูป L หรือ T ได้ ใช้เครื่องมือ “ประตู” เพื่อเจาะช่องเข้าออก',
    touch: 'ลากเส้นตรงบนพื้นห้องด้วยนิ้วเดียว หรือแตะเพื่อวาง 4 ช่อง · ใช้สองนิ้วเลื่อนแผนที่',
  },
  { id: 'del', label: 'ลบ', sub: 'แตะห้องหรือทางเดินที่จะลบ', hint: 'คลิกห้องหรือทางเดินที่จะลบ', touch: 'แตะห้องหรือทางเดินที่จะลบ' },
];
const touchScreen = () => matchMedia('(pointer: coarse)').matches;

const reasonText = (r: LayoutReason | string | undefined) =>
  r ? (LAYOUT_REASON_TH[r as LayoutReason] ?? 'ทำไม่ได้ตรงนี้') : '';

/**
 * "สร้างห้อง": a side panel (bottom sheet on phones) for the room builder. Land, rooms and corridors are drawn on
 * the map as a ghost (green when the house would take it, red with the reason when not) and sent only on ยืนยัน.
 */
export function BuildPanel({
  world,
  house,
  onClose,
  myUid = '',
  members = [],
}: {
  world: World;
  house: HouseSession;
  onClose: () => void;
  myUid?: string;
  members?: Member[];
}) {
  const tool = world.buildTool.value;
  const ghost = world.ghost.value;
  const pick = world.delPick.value;
  const [floor, setFloor] = useState(0);
  const [wall, setWall] = useState(0);
  const [name, setName] = useState('');
  const [sure, setSure] = useState(false);
  // ปรับห้อง: the picked room's name and styles
  const picked = world.editSel.value;
  const [eName, setEName] = useState('');
  const [eFloor, setEFloor] = useState(0);
  const [eWall, setEWall] = useState(0);
  const [undo, setUndo] = useState<{ id: number; name: string } | null>(null);
  const undoTimer = useRef(0);
  const deleted = (room: { id: number; name: string }) => {
    setUndo(room);
    clearTimeout(undoTimer.current);
    undoTimer.current = window.setTimeout(() => setUndo(null), UNDO_BAR_MS);
  };
  // a deleted room was asked back: the next "no" of the house is about that
  const asked = useRef(false);
  const bring = (id: number) => {
    asked.current = true;
    house.send({ t: 'room.undo', id });
  };
  // a whole plan: sent (waiting for the house) and placed (the bar offers to take it back)
  const planSent = useRef<{ id: string; dx: number; dy: number } | null>(null);
  const [planUndo, setPlanUndo] = useState<{ id: string; dx: number; dy: number } | null>(null);

  // the world reads these when it sends
  world.buildStyle = { floor, wall, name };
  world.editStyle = { floor: eFloor, wall: eWall, name: eName };
  useEffect(() => {
    house.onLayoutError = (reason) => {
      planSent.current = null;
      world.layoutRefused();
      if (!asked.current) return toast(`สร้างไม่ได้: ${reasonText(reason)}`);
      asked.current = false;
      goneRooms().then((m) => toast(`กู้คืนไม่ได้: ${m.whyNotBack(reason)}`), markStale);
      house.send({ t: 'room.gone' });
    };
    house.onLayout = (m) => {
      if (m.did === 'room.undo') {
        toast('กู้ห้องคืนแล้ว');
        asked.current = false;
        setUndo((u) => (u?.id === m.room ? null : u));
      }
      if (m.did === 'prefab' && planSent.current) {
        const { id, dx, dy } = planSent.current;
        planSent.current = null;
        setPlanUndo({ id, dx, dy });
        clearTimeout(undoTimer.current);
        undoTimer.current = window.setTimeout(() => setPlanUndo(null), UNDO_BAR_MS);
        toast(`วาง${planById(id, house.map.value)?.name ?? 'ผัง'}แล้ว`);
      }
    };
    return () => {
      house.onLayoutError = undefined;
      house.onLayout = undefined;
    };
  }, [house, world]);
  useEffect(() => () => clearTimeout(undoTimer.current), []);
  // picking another room loads its name and styles
  const pickedRoom = house.layout.value.rooms.find((r) => r.id === picked);
  useEffect(() => {
    if (!pickedRoom) return;
    setEName(pickedRoom.name);
    setEFloor(pickedRoom.floor);
    setEWall(pickedRoom.wall);
  }, [picked]);
  const editChanged =
    !!pickedRoom && (eName.trim() !== pickedRoom.name || eFloor !== pickedRoom.floor || eWall !== pickedRoom.wall);
  useEffect(() => setSure(false), [pick?.id, pick?.kind]);
  // a phone shows a few lines of the panel: what the ลบ card says or asks comes into sight by itself
  useEffect(() => {
    document.querySelector('.build-status')?.scrollIntoView({ block: 'nearest' });
  }, [pick, sure]);
  // changing the style of the room being drawn only matters at confirm time; changing the land size moves the ghost
  const choose = (t: BuildTool) => world.setBuildTool(t);
  const [shut, setShut] = useState<ReadonlySet<BuildTool>>(
    () => new Set(TOOLS.filter((t) => remembered(shutKey(t.id))).map((t) => t.id)),
  );
  const fold = (t: BuildTool) => {
    const next = new Set(shut);
    if (!next.delete(t)) next.add(t);
    setShut(next);
    remember(shutKey(t), next.has(t));
  };

  const layout = house.layout.value;
  // what can still be brought back: asked for when the panel opens, and again when a room goes or comes, whoever did it
  const online = house.status.value === 'open';
  const roomIds = layout.rooms.map((r) => r.id).join();
  useEffect(() => {
    if (online) house.send({ t: 'room.gone' });
  }, [house, online, roomIds]);
  const gone = house.roomsGone.value.length;
  const area = layout.land.reduce((n, p) => n + p.w * p.h, 0);
  const g = ghost;
  const erase = world.wallErase.value;
  const landErase = world.landErase.value;
  const landMode = landErase ? 'erase' : world.landBox.value ? 'box' : 'brush';
  const brush = world.brushSize.value;
  const painted = world.paintCount.value;
  const inner = g?.tool === 'room' ? roomFloor(g.rect) : null;

  const remove = () => {
    const what = world.confirmDelete();
    setSure(false);
    if (what?.kind === 'room') deleted(what);
  };

  const gPlan = g?.tool === 'plan' ? planById(g.plan ?? '', house.map.value) : undefined;
  const status = g && (
    <div class="build-status" role="status" data-ok={g.ok ? '1' : '0'}>
      <b>
        {gPlan
          ? `${gPlan.name} · ${gPlan.rooms.length} ห้อง ${gPlan.corridors.length} ทางเดิน`
          : g.tool === 'wall'
            ? `${g.action === 'remove' ? 'ลบกำแพง' : 'กำแพง'} ${Math.max(g.rect.w, g.rect.h)} ช่อง`
            : g.tool === 'door'
              ? g.ok
                ? g.action === 'remove'
                  ? 'ปิดประตูที่เปิดเอง'
                  : `เปิดประตู ${Math.max(g.rect.w, g.rect.h)} ช่อง`
                : 'ประตู'
              : `${g.rect.w} × ${g.rect.h} ช่อง`}
        {g.tool === 'land' && ` · เหลือ ${Math.max(0, MAX_LAND_TILES - area - g.rect.w * g.rect.h)} ช่อง`}
        {inner && inner.w > 0 && inner.h > 0 && ` · พื้นใช้งาน ${inner.w} × ${inner.h}`}
      </b>
      <span>
        {g.ok
          ? g.pinned
            ? g.tool === 'wall' && g.action === 'remove'
              ? 'ลบได้ ✓'
              : 'วางได้ ✓'
            : g.tool === 'door'
              ? 'คลิกเพื่อเลือก'
              : 'ลากให้ได้ขนาดที่ต้องการ'
          : reasonText(g.reason)}
      </span>
    </div>
  );
  const options = (t: BuildTool) => {
    switch (t) {
      case 'land':
        return (
          <>
            <div class="build-modes build-land-modes">
              {LAND_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  class="build-mode-ico"
                  aria-label={m.label}
                  title={m.label}
                  aria-pressed={landMode === m.id}
                  data-mode={m.id}
                  onClick={() => world.setLandMode(m.id)}
                >
                  <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
                    {m.icon}
                  </svg>
                </button>
              ))}
            </div>
            {landMode !== 'box' && (
              <div class="build-modes" title="ขนาดแปรง">
                <span>แปรง</span>
                {([1, 2, 3] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    class="btn xs"
                    aria-label={`แปรง ${n} ช่อง`}
                    aria-pressed={brush === n}
                    data-brush={n}
                    onClick={() => world.setBrushSize(n)}
                  >
                    {n} ช่อง
                  </button>
                ))}
              </div>
            )}
            {g && g.tool === 'land' && (
              <div class="build-status" role="status" data-ok={g.ok ? '1' : '0'}>
                <b>
                  {landErase ? 'ลบ' : 'ทา'} {painted} ช่อง
                  {!landErase && ` · เหลือ ${Math.max(0, MAX_LAND_TILES - area - painted)} ช่อง`}
                </b>
                <span>{g.ok ? (g.pinned ? 'ยืนยันได้ ✓' : 'ลากต่อได้เลย') : reasonText(g.reason)}</span>
              </div>
            )}
            <small>
              {landErase
                ? 'ลากทับที่ดินที่จะเอาออก (ช่องที่มีห้องหรือของอยู่ลบไม่ได้) แล้วกดยืนยันครั้งเดียว'
                : landMode === 'box'
                  ? `ลากเป็นกรอบสี่เหลี่ยม ปล่อยเมาส์แล้วช่องว่างในกรอบทั้งหมดจะถูกทา ต่อจากขอบที่ดินเดิม ใช้ไป ${area} / ${MAX_LAND_TILES} ช่อง แล้วกดยืนยันครั้งเดียว`
                  : `ลากระบายต่อจากขอบที่ดินเดิม ที่ดินใหม่ใช้ไป ${area} / ${MAX_LAND_TILES} ช่อง แล้วกดยืนยันครั้งเดียว`}
            </small>
          </>
        );
      case 'room':
        return (
          <>
            <Swatches key="room-floor" section="room-floor" label="พื้น" kind="floor" value={floor} onPick={setFloor} />
            <Swatches key="room-wall" section="room-wall" label="ผนัง" kind="wall" value={wall} onPick={setWall} />
            <RoomPreview floor={floor} wall={wall} />
            <label class="build-name">
              ชื่อห้อง
              <input
                type="text"
                maxLength={ROOM_NAME_MAX}
                placeholder="ไม่ใส่ก็ได้"
                value={name}
                onInput={(e) => setName((e.target as HTMLInputElement).value)}
              />
            </label>
            {status}
            <small>
              {layout.rooms.length} / {MAX_ROOMS} ห้อง · ห้องกั้นเสียงรอบตัว ยกเว้นคอลและโต๊ะเกม
            </small>
          </>
        );
      case 'prefab':
        return (
          <>
            <PrefabList world={world} map={house.map.value} />
            {status}
            <small>
              {layout.rooms.length} / {MAX_ROOMS} ห้อง · {house.homeDecor.value.length} / {MAX_DECOR} ชิ้นของแต่ง
            </small>
          </>
        );
      case 'corridor':
        return (
          <>
            <Swatches key="path-floor" section="path-floor" label="พื้น" kind="floor" value={floor} onPick={setFloor} />
            {status}
            <small>
              {layout.corridors.length} / {MAX_CORRIDORS} ทางเดิน
            </small>
          </>
        );
      case 'door':
        return status;
      case 'wall':
        return (
          <>
            <div class="build-modes">
              <button type="button" class="btn xs" aria-pressed={!erase} onClick={() => world.setWallErase(false)}>
                วาดกำแพง
              </button>
              <button type="button" class="btn xs" aria-pressed={erase} onClick={() => world.setWallErase(true)}>
                ลบกำแพง
              </button>
            </div>
            {status}
            <small>
              {erase
                ? 'แตะกำแพงเพื่อลบทั้งเส้น หรือลากทับส่วนที่จะลบ'
                : `${(layout.walls ?? []).length} / ${MAX_WALLS} เส้น · ห้องยังเป็นห้องเดียว เสียงไม่ถูกแบ่ง`}
            </small>
          </>
        );
      case 'move':
        return status ?? <small>แตะ แล้วลากห้องไปวาง ของข้างในไปด้วย</small>;
      case 'edit':
        return pickedRoom ? (
          <>
            <label class="build-name">
              ชื่อห้อง
              <input
                type="text"
                maxLength={ROOM_NAME_MAX}
                placeholder="ไม่ใส่ก็ได้"
                value={eName}
                onInput={(e) => setEName((e.target as HTMLInputElement).value)}
              />
            </label>
            <Swatches key="edit-floor" section="edit-floor" label="พื้น" kind="floor" value={eFloor} onPick={setEFloor} />
            <Swatches key="edit-wall" section="edit-wall" label="ผนัง" kind="wall" value={eWall} onPick={setEWall} />
            <RoomPreview floor={eFloor} wall={eWall} />
            {status}
            <small>
              ห้องนี้ {pickedRoom.w} × {pickedRoom.h} ช่อง · ลากที่จับกลางขอบเพื่อขยาย / ย่อ
            </small>
          </>
        ) : (
          <small>แตะห้องที่จะปรับ</small>
        );
      case 'del':
        if (!pick && !gone) return null;
        return (
          <>
            {pick &&
              (sure ? (
                <div class="build-status" role="alertdialog" aria-label="ยืนยันการลบ" data-ok="0">
                  {pick.kind === 'room' ? (
                    <b>{askDelete(pick.name)}</b>
                  ) : pick.kind === 'land' ? (
                    <b>ลบ{pick.name} ? ลบแล้วเอากลับมาไม่ได้ ต้องเพิ่มที่ดินใหม่</b>
                  ) : (
                    <b>ลบทางเดินนี้ ?</b>
                  )}
                  <button type="button" class="btn sm stop" onClick={remove}>
                    ยืนยันลบ
                  </button>
                </div>
              ) : (
                <div class="build-status" role="status" data-ok="0">
                  <b>{pick.kind === 'room' ? `ห้อง: ${pick.name}` : pick.kind === 'land' ? pick.name : 'ทางเดิน'}</b>
                  <span>{pick.reason ? reasonText(pick.reason) : 'เลือกไว้แล้ว กดยืนยันเพื่อลบ'}</span>
                </div>
              ))}
            {gone > 0 && <GoneRooms house={house} onBack={bring} />}
          </>
        );
      default:
        return null;
    }
  };
  const meta = (t: (typeof TOOLS)[number]) => (touchScreen() ? t.touch : t.hint);
  // a folded card hides the choices, never why the house will not take what is being drawn
  const keptWhenShut = (t: BuildTool) => {
    if (!g || g.ok) return null;
    if (t !== 'land') return status;
    return (
      <div class="build-status" role="status" data-ok="0">
        <span>{reasonText(g.reason)}</span>
      </div>
    );
  };

  return (
    <>
      <aside class="decor build" aria-label="สร้างห้อง">
        <header>
          <h2>สร้างห้อง</h2>
          <button type="button" class="btn sm primary" onClick={onClose}>
            เสร็จ
          </button>
        </header>
        <div class="build-list">
          {TOOLS.map((t) => {
            const on = tool === t.id;
            // the chosen tool's card folds to its header; it is remembered tool by tool. The delete card stays open: it names
            // what goes and asks before it goes
            const body = on ? options(t.id) : null;
            const folds = !!body && t.id !== 'del';
            const open = !!body && !(folds && shut.has(t.id));
            const shown = open ? body : body ? keptWhenShut(t.id) : null;
            return (
              <section class="build-row" key={t.id} data-on={on ? '1' : '0'}>
                <div class="build-head">
                  <button
                    type="button"
                    class="build-tool"
                    aria-label={t.label}
                    aria-pressed={on}
                    onClick={() => (folds ? fold(t.id) : choose(t.id))}
                  >
                    <ToolIcon tool={t.id} />
                    <span>
                      <b>{t.label}</b>
                      <small>
                        {on && (open || !body) ? meta(t) : t.sub}
                        {t.id === 'del' && !on && gone > 0 && ` · กู้คืนได้ ${gone} ห้อง`}
                      </small>
                    </span>
                  </button>
                  {folds && (
                    <button
                      type="button"
                      class="build-fold"
                      aria-label={`${open ? 'พับ' : 'กาง'}ตัวเลือก ${t.label}`}
                      aria-expanded={open}
                      onClick={() => fold(t.id)}
                    >
                      <Icon name="chev" />
                    </button>
                  )}
                </div>
                {shown && <div class="build-body">{shown}</div>}
              </section>
            );
          })}
        </div>
        {undo && (
          <div class="build-undo" role="status">
            <span>ลบ “{undo.name}” แล้ว</span>
            <button
              type="button"
              class="btn xs"
              onClick={() => {
                bring(undo.id);
                setUndo(null);
              }}
            >
              เลิกลบ
            </button>
          </div>
        )}
        {planUndo && (
          <div class="build-undo" role="status">
            <span>วาง{planById(planUndo.id, house.map.value)?.name ?? 'ผัง'}แล้ว</span>
            <button
              type="button"
              class="btn xs"
              data-plan-undo
              onClick={() => {
                house.send({
                  t: 'room.unplan',
                  plan: planUndo.id,
                  ...(planUndo.dx || planUndo.dy ? { dx: planUndo.dx, dy: planUndo.dy } : {}),
                });
                setPlanUndo(null);
              }}
            >
              เลิกวาง
            </button>
          </div>
        )}
        <div class="build-acts">
          <button
            type="button"
            class="btn sm"
            disabled={!g && !pick && !(tool === 'edit' && pickedRoom)}
            onClick={() => (sure ? setSure(false) : world.cancelGhost())}
          >
            ยกเลิก
          </button>
          <button
            type="button"
            class="btn sm primary"
            disabled={
              pick
                ? sure || !!pick.reason
                : tool === 'edit'
                  ? !pickedRoom || (g ? !g.ok || !g.pinned : !editChanged)
                  : !g?.ok || !g.pinned
            }
            onClick={() => {
              if (pick) return setSure(true);
              if (tool === 'edit') return world.confirmEdit();
              const plan = g?.tool === 'plan' ? g.plan : '';
              if (world.confirmGhost() && plan) planSent.current = { id: plan, ...world.planShift };
            }}
          >
            ยืนยัน
          </button>
        </div>
        <small class="decor-credit">{ROOMS_CREDIT}</small>
      </aside>
      <RoomMenu world={world} house={house} myUid={myUid} members={members} onDeleted={deleted} />
    </>
  );
}

/**
 * The menu a right-click (long press on touch) on a room opens in build mode. Only what this person may use: the build
 * tools (staff), lock and plate (the room's owner), give the room (its owner, or staff), delete (staff, with the same
 * confirm and the same "เลิกลบ" as the ลบ tool).
 */
function RoomMenu(props: {
  world: World;
  house: HouseSession;
  myUid: string;
  members: Member[];
  onDeleted: (gone: { id: number; name: string }) => void;
}) {
  const { world, house, myUid, members } = props;
  const at = world.roomMenu.value;
  const [step, setStep] = useState<'' | 'plate' | 'give' | 'del'>('');
  const [plate, setPlate] = useState('');
  const [find, setFind] = useState('');
  const [pick, setPick] = useState('');
  const room = at ? house.layout.value.rooms.find((r) => r.id === at.id) : undefined;
  useEffect(() => {
    setStep('');
    setFind('');
    setPick('');
    setPlate(room?.plate ?? '');
  }, [at?.id, at?.x, at?.y]);
  if (!at || !room) return null;
  const staff = house.can('build');
  const mine = room.priv === true && room.owner === myUid;
  const items = {
    build: staff && !(room.owner && room.owner !== myUid && !staff),
    own: mine,
    give: room.priv === true && (mine || staff),
    del: staff,
  };
  if (!items.build && !items.own && !items.give && !items.del) return null;
  const rooms = house.layout.value.rooms;
  const own = (op: string, extra: Record<string, unknown> = {}) =>
    house.send({ t: 'room.own', id: room.id, op, ...extra } as never);
  const close = () => (world.roomMenu.value = null);
  const name = room.name || `ห้อง ${room.id}`;
  const people = members
    .filter((m) => m.uid !== myUid && m.uid !== room.owner)
    .filter((m) => !find.trim() || m.name.includes(find.trim()));
  const chosen = members.find((m) => m.uid === pick);
  const chosenHas = chosen && rooms.find((r) => r.owner === chosen.uid && r.id !== room.id);
  const style = { '--x': `${at.x}px`, '--y': `${at.y}px` };
  return (
    <div class="room-menu" role="menu" aria-label={`เมนูห้อง ${name}`} data-room-menu={room.id} style={style}>
      <div class="rm-who">{mine || room.owner ? plateText(room) : name}</div>
      {step === '' && (
        <>
          {items.build && (
            <>
              <button type="button" role="menuitem" onClick={() => world.useRoomTool(room.id, 'edit')}>
                <Icon name="pen" />
                ปรับห้อง
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  world.useRoomTool(room.id, 'move');
                  toast('ลากห้องไปวางที่ใหม่ ของข้างในย้ายตามไปด้วย');
                }}
              >
                <Icon name="swap" />
                ย้ายห้อง
              </button>
            </>
          )}
          {items.own && (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  own(room.locked ? 'unlock' : 'lock');
                  close();
                }}
              >
                <Icon name={room.locked ? 'unlock' : 'lock'} />
                {room.locked ? 'ปลดล็อก' : 'ล็อก'}
              </button>
              <button type="button" role="menuitem" onClick={() => setStep('plate')}>
                <Icon name="note" />
                ตั้งชื่อป้าย
              </button>
            </>
          )}
          {items.give && (
            <button type="button" role="menuitem" onClick={() => setStep('give')}>
              <Icon name="userplus" />
              ยกห้องให้…
            </button>
          )}
          {items.del && (
            <>
              <hr />
              <button type="button" role="menuitem" class="del" onClick={() => setStep('del')}>
                <Icon name="trash" />
                ลบห้อง
              </button>
            </>
          )}
        </>
      )}
      {step === 'plate' && (
        <form
          class="rm-form"
          onSubmit={(e) => {
            e.preventDefault();
            own('plate', { text: plate.trim() });
            close();
          }}
        >
          <label>
            ชื่อบนป้ายประตู
            <input
              value={plate}
              maxLength={24}
              placeholder={`ห้องของ${room.ownerName ?? ''}`}
              onInput={(e) => setPlate((e.currentTarget as HTMLInputElement).value)}
            />
          </label>
          <div class="rm-acts">
            <button type="button" class="btn xs" onClick={() => setStep('')}>
              ยกเลิก
            </button>
            <button type="submit" class="btn xs primary">
              บันทึก
            </button>
          </div>
        </form>
      )}
      {step === 'give' && (
        <div class="rm-form">
          <input
            value={find}
            placeholder="ค้นชื่อสมาชิก"
            aria-label="ค้นชื่อสมาชิก"
            onInput={(e) => setFind((e.currentTarget as HTMLInputElement).value)}
          />
          <ul class="rm-list">
            {people.map((m) => (
              <li key={m.uid}>
                <button
                  type="button"
                  class={pick === m.uid ? 'on' : ''}
                  aria-pressed={pick === m.uid}
                  onClick={() => setPick(m.uid)}
                >
                  {m.name}
                </button>
              </li>
            ))}
          </ul>
          {chosenHas && <small>{chosen?.name} มีห้องอยู่แล้ว จะปล่อยห้องเดิมให้</small>}
          <div class="rm-acts">
            <button type="button" class="btn xs" onClick={() => setStep('')}>
              ยกเลิก
            </button>
            <button
              type="button"
              class="btn xs primary"
              disabled={!chosen}
              onClick={() => {
                if (!chosen) return;
                own(mine ? 'transfer' : 'give', { to: chosen.uid, ...(chosenHas ? { swap: true } : {}) });
                if (mine) toast(`ส่งข้อเสนอโอนห้องให้ ${chosen.name} แล้ว รอเขากดรับ`);
                close();
              }}
            >
              {mine ? 'ส่งข้อเสนอ' : 'ยกห้อง'}
            </button>
          </div>
        </div>
      )}
      {step === 'del' && (
        <div class="rm-form">
          <b>{askDelete(name)}</b>
          <div class="rm-acts">
            <button type="button" class="btn xs" onClick={() => setStep('')}>
              ยกเลิก
            </button>
            <button
              type="button"
              class="btn xs danger"
              data-room-del-ok
              onClick={() => {
                world.delPick.value = { kind: 'room', id: room.id, name };
                const gone = world.confirmDelete();
                close();
                if (gone?.kind === 'room') props.onDeleted({ id: gone.id, name: gone.name });
              }}
            >
              ยืนยันลบ
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** A real piece of the atlas: a floor patch (3 × 2 tiles) or a wall face (3 × 2 tiles, top cap included). */
const previewStyle = (kind: 'floor' | 'wall', i: number) => {
  const it = kind === 'floor' ? floorStyle(i) : wallStyle(i);
  return {
    backgroundColor: it.flat,
    backgroundImage: `url(${ROOMS_CATALOG.atlas})`,
    backgroundPosition: `-${it.x}px -${it.y}px`,
  };
};

/** A collapsed grid shows its first two rows of the narrow panel; a grid not much longer than that is left whole. */
const SWATCHES_SHORT = 6;
const SWATCHES_FOLD_OVER = 9;
const openKey = (section: string) => `tw-build-open-${section}`;
/** A tool card that was folded down to its header. */
const shutKey = (tool: BuildTool) => `tw-build-shut-${tool}`;
function remembered(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}
function remember(key: string, on: boolean) {
  try {
    localStorage.setItem(key, on ? '1' : '0');
  } catch {
    // no storage: it stays as chosen until the panel closes
  }
}

/** A row of tile previews for picking a floor or wall style: the real texture, crisp, with its Thai name. */
export function Swatches({
  label,
  kind,
  value,
  onPick,
  section,
}: {
  label: string;
  kind: 'floor' | 'wall';
  value: number;
  onPick: (i: number) => void;
  /** Where this grid is: a long one then folds, and this browser remembers whether it was left open. */
  section?: string;
}) {
  const items = kind === 'floor' ? ROOMS_CATALOG.floors : ROOMS_CATALOG.walls;
  const folds = !!section && items.length > SWATCHES_FOLD_OVER;
  const [open, setOpen] = useState(() => !!section && remembered(openKey(section)));
  const toggle = () => {
    setOpen(!open);
    remember(openKey(section!), !open);
  };
  return (
    <div class="build-sw">
      <span>{label}</span>
      <div class="build-sw-list">
        {items.map((it, i) =>
          folds && !open && i >= SWATCHES_SHORT && i !== value ? null : (
            <button
              type="button"
              key={it.id}
              title={it.name}
              aria-label={`${label} ${it.name}`}
              aria-pressed={value === i}
              onClick={() => onPick(i)}
            >
              <i class={`build-tile ${kind}`} style={previewStyle(kind, i)} />
              <small>{it.name}</small>
            </button>
          ),
        )}
      </div>
      {folds && (
        <button type="button" class="build-sw-more" aria-expanded={open} onClick={toggle}>
          {open ? 'ย่อ' : `ดูทั้งหมด (${items.length})`}
          <Icon name="chev" />
        </button>
      )}
    </div>
  );
}

/** The chosen floor and wall together: a small 6 × 5 tile room that follows the choices. */
export function RoomPreview({ floor, wall }: { floor: number; wall: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = ref.current?.getContext('2d');
    if (!g) return;
    let alive = true;
    const f = floorStyle(floor);
    const w = wallStyle(wall);
    const paint = (img: HTMLImageElement | null) => {
      if (!alive) return;
      g.clearRect(0, 0, 96, 80);
      const tile = (sx: number, sy: number, h: number, dx: number, dy: number, flat: string) => {
        if (img) g.drawImage(img, sx, sy, 16, h, dx, dy, 16, h);
        else {
          g.fillStyle = flat;
          g.fillRect(dx, dy, 16, h);
        }
      };
      const ends = [0, 16, 16, 16, 16, 32];
      for (let c = 0; c < 6; c++) {
        tile(w.x + ends[c]!, w.y, 32, c * 16, 0, w.flat);
        tile(w.x + ends[c]!, w.y + 32, 16, c * 16, 64, w.flat);
      }
      for (let r = 2; r < 4; r++) {
        tile(w.x + 64, w.y, 16, 0, r * 16, w.flat);
        tile(w.x + 64, w.y, 16, 80, r * 16, w.flat);
        for (let c = 1; c < 5; c++) tile(f.x + 16, f.y + 16, 16, c * 16, r * 16, f.flat);
      }
    };
    paint(null);
    loadRooms()
      .then(paint)
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [floor, wall]);
  return <canvas ref={ref} class="build-room-preview" width={96} height={80} aria-label="ตัวอย่างห้อง" />;
}

/** One template's picture (the room painted from the atlases), drawn into a canvas that scales to the card. */
function PrefabThumb({ p }: { p: Prefab }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let alive = true;
    const paint = () => {
      const art = prefabArt(p);
      const c = ref.current;
      const g = c?.getContext('2d');
      if (!alive || !art || !c || !g) return;
      g.clearRect(0, 0, c.width, c.height);
      g.drawImage(art, 0, 0);
    };
    paint();
    void prefabArtReady().then(paint);
    return () => {
      alive = false;
    };
  }, [p]);
  return <canvas ref={ref} class="prefab-thumb" width={p.w * 16} height={p.h * 16} />;
}

/** The list of ready-made rooms: a picture, the name and what is in it. */
function PrefabList({ world, map }: { world: World; map: MapVersion }) {
  const pick = world.prefabPick.value;
  return (
    <fieldset class="prefab-list">
      <legend class="sr-only">ห้องพร้อมใช้</legend>
      {PREFABS.map((p) => (
        <button
          type="button"
          key={p.id}
          class="prefab-card"
          data-prefab={p.id}
          aria-pressed={pick === p.id}
          onClick={() => world.setPrefab(p.id)}
        >
          <PrefabThumb p={p} />
          <b>{p.name}</b>
          <small>
            {p.w} × {p.h} ช่อง · {p.sub}
          </small>
        </button>
      ))}
      {plansOf(map).map((p) => (
        <button
          type="button"
          key={p.id}
          class="prefab-card plan-card"
          data-plan={p.id}
          aria-pressed={world.planPick.value === p.id}
          onClick={() => world.setPlan(p.id)}
        >
          <PlanThumb plan={p} />
          <b>{p.name}</b>
          <small>{p.sub}</small>
        </button>
      ))}
    </fieldset>
  );
}

/** A small picture of a whole plan: its land, corridors and rooms from above, doors on the corridor. */
function PlanThumb({ plan }: { plan: Plan }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const b = planBoxOf(plan);
  const K = 4;
  useEffect(() => {
    const g = ref.current?.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, b.w * K, b.h * K);
    const r = (t: { x: number; y: number; w: number; h: number }, c: string) => {
      g.fillStyle = c;
      g.fillRect((t.x - b.x) * K, (t.y - b.y) * K, t.w * K, t.h * K);
    };
    for (const t of plan.land) r(t, '#2f4a3a');
    for (const t of plan.corridors) r(t, '#c8a87c');
    for (const pr of plan.rooms) {
      const q = planRoom(pr)!;
      r(
        q.rect,
        q.p.private
          ? '#e4d6a6'
          : q.p.id === 'office-8' || q.p.id === 'farm-office' || q.p.id === 'space-office'
            ? '#d3cfd6'
            : q.p.id === 'pantry' || q.p.id === 'farm-kitchen' || q.p.id === 'space-kitchen'
              ? '#cdb48f'
              : '#dcebf2',
      );
      g.strokeStyle = '#3a3a50';
      g.lineWidth = 1;
      g.strokeRect((q.rect.x - b.x) * K + 0.5, (q.rect.y - b.y) * K + 0.5, q.rect.w * K - 1, q.rect.h * K - 1);
      for (const d of q.doors) r({ x: d.x, y: d.y, w: Math.max(d.w, 2), h: Math.max(d.h, 2) }, '#c8a87c');
    }
  }, [plan, b.x, b.y, b.w, b.h]);
  return <canvas ref={ref} class="prefab-thumb plan-thumb" width={b.w * K} height={b.h * K} />;
}
const planBoxOf = (plan: Plan) => planBounds(plan);
