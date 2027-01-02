import { type Look, plateText, roomZone, TILE } from '@tangwong/protocol';
import { useLayoutEffect, useRef } from 'preact/hooks';
import * as A from '../art/art.js';
import { DECOR_BY_ID, loadDecor } from '../art/decor';
import { traitsVersion } from '../art/lz-traits';
import type { HouseSession } from '../lib/house';
import type { LocalMedia } from '../lib/media';
import type { Mesh } from '../lib/rtc';
import { me, mode, toast } from '../lib/store';
import type { Door } from '../world/area-door';
import type { World } from '../world/engine';
import { avatarBatch, type Figure } from '../world/office-avatar';
import { OfficeCamera, type OfficeFrame, type PickBox, pickOffice } from '../world/office-camera';
import { Geometry, officeGL } from '../world/office-gl';
import { M, paint } from '../world/office-mesh';
import { buildOffice, drawOfficeDoors, wallSinks } from '../world/office-model';
import { Pictures } from '../world/office-picture';
import { firstQuality, LEVELS, Pace, pixelRatio, type Quality } from '../world/office-quality';
import { chooseDisplay } from './ViewPicker';
import '../styles/office.css';

interface OfficeProps {
  world: World;
  house: HouseSession;
  media: LocalMedia;
  mesh: Mesh;
  onRoom: (id: string) => void;
  onPerson: (sid: number, at: { x: number; y: number }) => void;
}

/** The level this machine settled on, kept while the page is open. */
let settled: Quality | null = null;
const TARGET = paint('#574dea', M.ring);
/** Least time between two pictures (ms): a fast screen shows every other frame, which halves the work on it. */
const BEAT = 10;

function unavailable() {
  chooseDisplay('map');
  toast('เครื่องนี้แสดงออฟฟิศ 3D ไม่ได้ในขณะนี้ กลับมาใช้แผนที่ 2D แล้ว', 5000);
}

const HUD = '.menu-btn, .loc, .topr > *, .small-activities, .office-nav';

/** A house without areas has no doors to others: one list, so that nothing is built again for it. */
const NO_GATES: readonly Door[] = [];

export function OfficeView(props: OfficeProps) {
  const { world, house, media, mesh } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const labelHost = useRef<HTMLDivElement>(null);
  const actions = useRef(props);
  actions.current = props;
  const camera = useRef(new OfficeCamera());

  useLayoutEffect(() => {
    const cv = canvas.current!;
    let gl: ReturnType<typeof officeGL>;
    try {
      gl = officeGL(cv);
    } catch {
      unavailable();
      return;
    }
    const labels = labelHost.current!;
    const machine = navigator as Navigator & { deviceMemory?: number };
    const pace = new Pace(
      settled ??
        firstQuality({
          renderer: gl.renderer(),
          touch: matchMedia('(pointer: coarse)').matches,
          cores: machine.hardwareConcurrency,
          memory: machine.deviceMemory,
        }),
      settled !== null,
    );
    /** Stands in for it in power saver, or once the page itself found frames slow: never the heaviest level. */
    const thrifty = new Pace(1);
    gl.quality = pace.quality;
    const sink = wallSinks(camera.current.yaw);
    const actors = new Geometry();
    const drawPerson = avatarBatch();
    let picks: PickBox[] = [];
    let lastX = world.self.x,
      lastY = world.self.y;
    const tags = new Map<string, HTMLElement>();
    let frame: OfficeFrame | undefined;
    let lastLayout: typeof house.layout.value | undefined;
    let lastDecor: typeof house.decor.value | undefined;
    let lastGates: readonly Door[] | undefined;
    let lastMap = '';
    let lastState = '';
    let lastLights: World['projectLights'];
    let lastOff = house.off.peek();
    let lastPaint = 0;
    let built = false;
    /** The people, doors and marks of the last picture: while they stay, turning the camera builds nothing. */
    let lastCrowd = '';
    // the map's own pictures give the furniture its colours and hang on the walls
    let atlas: HTMLImageElement | null = null;
    let pictures: Pictures | null = null;
    let pieces = 0;
    void loadDecor()
      .then((img) => {
        atlas = img;
        built = false;
      })
      .catch(() => {});
    let failed = false;
    let drag: { id: number; x: number; y: number; moved: boolean; pan: boolean } | null = null;
    let marker: { x: number; y: number; until: number } | null = null;
    /** `area`: the sign of a gate, which leads to that area of the house (0 = the house itself). */
    const roomPins: {
      x: number;
      y: number;
      id: string;
      name: string;
      area?: number;
      owner?: string;
      meet?: boolean;
    }[] = [];
    const crowd: { figure: Figure; look: Look; uid: string; mine: boolean; talking: boolean }[] = [];
    const drawn = new Set<string>();
    const hits: { x: number; y: number; k: number; sid: number }[] = [];
    const placed: { x: number; y: number }[] = [];
    /** What lies over the picture, in its own px: two rows of buttons and more on a phone. */
    let hud: DOMRect[] = [];
    let hudRead = Number.NEGATIVE_INFINITY;
    const readHud = (now: number) => {
      hudRead = now;
      const box = cv.getBoundingClientRect();
      hud = [...(cv.closest('.office-stage')?.parentElement?.querySelectorAll(HUD) ?? [])]
        .map((el) => el.getBoundingClientRect())
        .map((r) => new DOMRect(r.x - box.x, r.y - box.y, r.width, r.height));
    };
    /** The sign of a room under a button could neither be read nor pressed. */
    const covered = (text: string, x: number, y: number) => {
      const half = Math.min(90, 12 + text.length * 4);
      return hud.some((b) => b.width && x + half > b.left && x - half < b.right && y > b.top && y - 26 < b.bottom);
    };
    const show = (key: string, text: string, x: number, y: number, kind: string) => {
      if (!frame || x < 18 || y < 16 || x > frame.width - 18 || y > frame.height - 12) return;
      if (key.startsWith('r') && (y < 86 || y > frame.height - 86 || x < 46 || x > frame.width - 46)) return;
      if (key.startsWith('r') && covered(text, x, y)) return;
      // Let people take priority over signage. People sharing a spawn need separate clickable tags.
      for (const p of placed) {
        if (Math.abs(p.x - x) < 94 && Math.abs(p.y - y) < 28) {
          if (key.startsWith('r')) return;
          y = p.y - 29;
        }
      }
      let tag = tags.get(key);
      if (!tag) {
        tag = document.createElement(key === 'self' ? 'span' : 'button');
        if (tag instanceof HTMLButtonElement) {
          tag.type = 'button';
          tag.onclick = () => {
            if (key.startsWith('rproject:')) {
              const zone = key.slice('rproject:'.length);
              if (!house.area.peek() && world.projectLights?.has(zone)) world.c.onActivity?.(`team:${zone}`);
            } else if (key.startsWith('rgate')) world.goToArea(Number(key.slice(5)));
            else if (key.startsWith('r')) actions.current.onRoom(key.slice(1));
            else {
              const r = tag!.getBoundingClientRect();
              actions.current.onPerson(Number(key), { x: r.left + r.width / 2, y: r.top + r.height });
            }
          };
        }
        labels.append(tag);
        tags.set(key, tag);
      }
      tag.className = kind;
      if (text !== tag.textContent) tag.textContent = text;
      tag.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px) translate(-50%, -100%)`;
      placed.push({ x, y });
      drawn.add(key);
    };
    const draw = (now: number, cap: number) => {
      const self = me.peek();
      const w = cv.clientWidth,
        h = cv.clientHeight;
      if (!self || !w || !h || now - lastPaint < BEAT) return;
      const rate = cap > 1 || pace.quality < 2 ? pace : thrifty;
      const quality = rate.quality;
      if (quality !== gl.quality) {
        gl.quality = quality;
        built = false;
      }
      // the shaders of a level take a moment; the page goes on, and the last picture stays until they are ready
      if (!gl.ready) return;
      const cam = camera.current;
      cam.step(now);
      // Jumping to another room ends an exploratory pan. Keep the chosen zoom and viewing angle.
      if (Math.hypot(lastX - world.self.x, lastY - world.self.y) > 30) cam.panX = cam.panY = 0;
      lastX = world.self.x;
      lastY = world.self.y;
      const dark = mode.peek() === 'night';
      const area = house.area.peek();
      const layout = area ? world.layout : house.layout.peek(),
        decor = house.decor.peek(),
        gates = world.gates?.list() ?? NO_GATES;
      const map = `${A.MAP.ver}-${dark}-${area}`;
      const rebuild =
        !built ||
        lastLayout !== layout ||
        lastDecor !== decor ||
        lastGates !== gates ||
        map !== lastMap ||
        pieces !== DECOR_BY_ID.size ||
        !!pictures?.arrived(now);
      const ratio = pixelRatio(quality, w, h, cap, window.devicePixelRatio);
      const speaking = mesh.speaking.peek();
      const people = world.around();
      const actorState = (a: World['self']) => [
        a.x,
        a.y,
        a.dir,
        a.sit,
        a.moving,
        a.say && a.say.until > now && a.say.text,
      ];
      if (marker && marker.until < now) marker = null;
      const state = JSON.stringify([
        w,
        h,
        ratio,
        cam,
        marker,
        actorState(world.self),
        self.name,
        self.look,
        self.uid,
        traitsVersion(),
        media.loud.peek(),
        media.mic.peek(),
        ...people.map((p) => [p.sid, p.uid, p.name, p.look, p.lock, speaking.has(p.sid), actorState(p)]),
        world.officeDoors.map((d) => d.f),
        house.meet.peek()?.locked,
        ...Object.values(house.meets.peek()).map((m) => m.locked),
      ]);
      // the first frames are timed, so they are drawn even when nothing moves
      const timed = rate.timing;
      const lights = area ? undefined : world.projectLights;
      const off = house.off.peek();
      if (!rebuild && state === lastState && !timed && lights === lastLights && off === lastOff) return;
      lastLights = lights;
      lastOff = off;
      lastState = state;
      lastPaint = now;
      const width = Math.round(w * ratio),
        height = Math.round(h * ratio);
      if (rebuild || cv.width !== width || cv.height !== height || now - hudRead > 1000) readHud(now);
      if (cv.width !== width) cv.width = width;
      if (cv.height !== height) cv.height = height;
      if (rebuild) {
        built = true;
        const mesh = new Geometry();
        mesh.detail = LEVELS[quality].detail;
        pictures = Pictures.from(atlas);
        pieces = DECOR_BY_ID.size;
        const { pools, bounds } = buildOffice(mesh, layout, decor, dark, pictures, gates);
        gl.build({ mesh, pools, bounds, sheet: pictures?.canvas ?? null });
        lastCrowd = '';
        picks = mesh.picks.filter((p) => Number.isFinite(p.min[0]));
        lastLayout = layout;
        lastDecor = decor;
        lastGates = gates;
        lastMap = map;
        roomPins.length = 0;
        for (const r of layout.rooms) {
          roomPins.push({
            x: (r.x + r.w / 2) * TILE,
            y: (r.y + 2) * TILE,
            id: roomZone(r.id),
            name: r.priv && r.owner ? plateText(r) : r.name || `ห้อง ${r.id}`,
            ...(r.priv && r.owner && { owner: r.owner }),
            ...(r.meet && { meet: true }),
          });
        }
        for (const z of A.ZONES)
          if (z.id === 'whisper' || z.id === 'meet')
            roomPins.push({ id: z.id, x: z.r[0] + z.r[2] / 2, y: z.r[1], name: z.name, meet: z.id === 'meet' });
        for (const g of gates)
          roomPins.push({
            ...g,
            id: `gate${g.area}`,
            name: g.area ? `ไป${house.areaName(g.area)}` : 'กลับบ้าน',
          });
      }
      frame = cam.frame(world.self.x, world.self.y, w, h);
      hits.length = 0;
      placed.length = 0;
      drawn.clear();
      crowd.length = 0;
      let sharedSpawn = 0;
      const person = (
        actor: World['self'],
        user: typeof self | (typeof people)[number],
        sid: number,
        talking: boolean,
      ) => {
        // The map spawns people on a single point. Separate overlapping silhouettes in camera
        // space, keeping the exact coordinates in the movement, hearing and seating model.
        let offset = 0;
        if (sid && !actor.sit && !actor.moving && Math.hypot(actor.x - world.self.x, actor.y - world.self.y) < 8) {
          const i = sharedSpawn++;
          offset = (i % 2 ? -1 : 1) * Math.min(30, 14 * (1 + (i >> 1)));
        }
        const figure = offset
          ? { ...actor, x: actor.x + offset * Math.cos(cam.yaw), y: actor.y - offset * Math.sin(cam.yaw) }
          : actor;
        const pos = frame!.project(figure.x, figure.y, 31);
        if (!pos) return;
        const hit = frame!.project(figure.x, figure.y, 14);
        if (sid && hit) hits.push({ ...hit, sid });
        if (frame!.avatarVisible(figure.x, figure.y))
          crowd.push({ figure, look: user.look, uid: user.uid, mine: !sid, talking });
        const line = actor.say && actor.say.until > now ? actor.say.text : house.named(user.name, user.uid);
        show(
          sid ? String(sid) : 'self',
          line,
          pos.x,
          pos.y,
          `office-name${sid ? '' : ' mine'}${talking ? ' talking' : ''}`,
        );
      };
      person(world.self, self, 0, media.mic.peek() && media.loud.peek());
      for (const p of people) person(p, p, p.sid, speaking.has(p.sid));
      for (const pin of roomPins) {
        const pos = frame.project(pin.x, pin.y, pin.area === undefined ? 22 : 40);
        if (!pos || pos.k < 0.56) continue;
        const locked =
          pin.id === 'whisper'
            ? people.some((p) => p.zone === 'whisper' && p.lock)
            : house.viewOf(pin.id)?.locked || layout.rooms.some((r) => roomZone(r.id) === pin.id && r.locked);
        // a meeting room says the holiday, or how many are on leave; a room of somebody that they are
        const name = pin.meet && off.tag ? `${pin.name} · ${off.tag}` : house.named(pin.name, pin.owner);
        show(`r${pin.id}`, `${locked ? '🔒 ' : ''}${name}`, pos.x, pos.y, 'office-room');
      }
      // Keep people and room buttons ahead of optional indicators when the view is crowded.
      if (lights)
        for (const pin of roomPins) {
          const light = lights.get(pin.id);
          if (!light || !drawn.has(`r${pin.id}`)) continue;
          const pos = frame.project(pin.x, pin.y, 22);
          if (!pos) continue;
          const key = `rproject:${pin.id}`;
          show(key, light.text, pos.x, pos.y + (pos.y < 115 ? 29 : -29), 'office-project');
          const tag = tags.get(key);
          if (tag && tag.getAttribute('aria-label') !== `ภาพรวมทีม ${pin.name} · ${light.text}`) {
            tag.style.setProperty('--lamp', light.colour);
            tag.setAttribute('aria-label', `ภาพรวมทีม ${pin.name} · ${light.text}`);
          }
        }
      for (const [key, tag] of tags)
        if (!drawn.has(key)) {
          tag.remove();
          tags.delete(key);
        }
      // fewer corners on people who are only a few pixels high
      const detail = Math.min(LEVELS[quality].detail, cam.distance > 700 ? 0 : cam.distance > 270 ? 1 : 2) as Quality;
      const same = JSON.stringify([
        detail,
        marker,
        traitsVersion(),
        world.officeDoors.map((d) => d.f),
        ...crowd.map((c) => [
          c.figure.x,
          c.figure.y,
          c.figure.dir,
          c.figure.sit,
          c.figure.moving && c.figure.walk,
          c.uid,
          c.look,
          c.mine,
          c.talking,
        ]),
      ]);
      const still = same === lastCrowd;
      if (!still) {
        lastCrowd = same;
        actors.reset();
        actors.detail = detail;
        drawOfficeDoors(actors, world.officeDoors);
        for (const c of crowd) drawPerson(actors, c.figure, c.look, c.uid, c.mine, c.talking);
        if (marker) actors.ring(marker.x, marker.y, 0.9, 3.4, 1, TARGET);
      }
      cv.classList.add('ready');
      const began = performance.now();
      gl.paint(frame, actors, dark, wallSinks(cam.yaw, sink), still);
      if (timed) {
        gl.finish();
        // (a lighter level is drawn at once, on the next frame)
        if (rate.took(performance.now() - began)) lastState = '';
        if (!pace.timing) settled = pace.quality;
      }
    };

    world.office = {
      get yaw() {
        return camera.current.yaw;
      },
      zoom(delta) {
        camera.current.scale(delta > 0 ? 0.8 : 1.25);
      },
      recenter() {
        camera.current = new OfficeCamera();
      },
      draw(now, cap) {
        if (failed) return;
        try {
          draw(now, cap);
        } catch {
          failed = true;
          unavailable();
        }
      },
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      camera.current.scale(Math.exp(Math.max(-0.4, Math.min(0.4, e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)))));
    };
    const down = (e: PointerEvent) => {
      if (!e.isPrimary) return;
      cv.focus();
      cv.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, pan: e.shiftKey || e.button !== 0 };
    };
    const move = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id || !frame) return;
      const dx = e.clientX - drag.x,
        dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 4) return;
      const cam = camera.current;
      if (drag.pan) {
        const cx = frame.width / 2,
          cy = frame.height / 2;
        const p = frame.floor(cx + dx, cy + dy);
        if (p) {
          cam.panX += frame.cx - p.x;
          cam.panY += frame.cy - p.y;
        }
      } else cam.rotate(dx, dy);
      drag.moved = true;
      drag.x = e.clientX;
      drag.y = e.clientY;
    };
    const up = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const tap = !drag.moved && !drag.pan;
      drag = null;
      if (!frame || !tap) return;
      const rect = cv.getBoundingClientRect(),
        x = e.clientX - rect.left,
        y = e.clientY - rect.top;
      for (const v of hits) {
        if (Math.abs(v.x - x) < 8 * v.k && Math.abs(v.y - y) < 13 * v.k) {
          actions.current.onPerson(v.sid, { x: e.clientX, y: e.clientY });
          return;
        }
      }
      const point = frame.floor(x, y);
      if (point) {
        marker = { ...point, until: performance.now() + 680 };
        world.activateAt(point.x, point.y, e, pickOffice(frame, point, picks, sink));
      }
    };
    const cancel = () => {
      drag = null;
    };
    cv.addEventListener('wheel', wheel, { passive: false });
    cv.addEventListener('pointerdown', down);
    cv.addEventListener('pointermove', move);
    cv.addEventListener('pointerup', up);
    cv.addEventListener('lostpointercapture', cancel);
    cv.addEventListener('webglcontextlost', unavailable);
    return () => {
      world.office = null;
      cv.removeEventListener('webglcontextlost', unavailable);
      cv.removeEventListener('wheel', wheel);
      cv.removeEventListener('pointerdown', down);
      cv.removeEventListener('pointermove', move);
      cv.removeEventListener('pointerup', up);
      cv.removeEventListener('lostpointercapture', cancel);
      gl.dispose();
    };
  }, [world, house, media, mesh]);

  const turn = (way: 1 | -1) =>
    camera.current.turn(
      (way * Math.PI) / 6,
      performance.now(),
      !matchMedia('(prefers-reduced-motion: reduce)').matches,
    );
  return (
    <div class="office-stage">
      <canvas
        ref={canvas}
        tabIndex={0}
        aria-label="ออฟฟิศ 3D"
        aria-describedby="office-help"
        onContextMenu={(e) => e.preventDefault()}
      />
      <div class="office-tags" ref={labelHost} />
      <div class="office-nav px">
        <span id="office-help">WASD เดิน · ลากเพื่อหมุน · Shift + ลากเพื่อเลื่อน · เลื่อนล้อเพื่อซูม</span>
        <button type="button" aria-label="หมุนกล้องซ้าย" onClick={() => turn(-1)}>
          <svg
            aria-hidden="true"
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linejoin="round"
          >
            <path d="M3 11a9 9 0 1 1 3 8M3 4v7h7" />
          </svg>
        </button>
        <button type="button" aria-label="หมุนกล้องขวา" onClick={() => turn(1)}>
          <svg
            aria-hidden="true"
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linejoin="round"
          >
            <path d="M21 11a9 9 0 1 0-3 8m3-15v7h-7" />
          </svg>
        </button>
      </div>
    </div>
  );
}
