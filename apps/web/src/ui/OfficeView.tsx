import { plateText, roomZone, TILE } from '@tangwong/protocol';
import { useLayoutEffect, useRef } from 'preact/hooks';
import * as A from '../art/art.js';
import { traitsVersion } from '../art/lz-traits';
import type { HouseSession } from '../lib/house';
import type { LocalMedia } from '../lib/media';
import type { Mesh } from '../lib/rtc';
import { me, mode, toast } from '../lib/store';
import type { World } from '../world/engine';
import { isLevel } from '../world/levels';
import { avatarBatch, drawAvatar } from '../world/office-avatar';
import { OfficeCamera, type OfficeFrame, type PickBox, pickOffice } from '../world/office-camera';
import { Geometry, officeGL } from '../world/office-gl';
import { buildOffice, drawOfficeDoors } from '../world/office-model';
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

function unavailable() {
  chooseDisplay('map');
  toast('เครื่องนี้แสดงออฟฟิศ 3D ไม่ได้ในขณะนี้ กลับมาใช้แผนที่ 2D แล้ว', 5000);
}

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
    const actors = new Geometry();
    const cachedAvatar = avatarBatch();
    let picks: PickBox[] = [];
    let lastX = world.self.x,
      lastY = world.self.y;
    const tags = new Map<string, HTMLElement>();
    let frame: OfficeFrame | undefined;
    let lastLayout: typeof house.layout.value | undefined;
    let lastDecor: typeof house.decor.value | undefined;
    let lastMap = '';
    let lastState = '';
    let failed = false;
    let drag: { id: number; x: number; y: number; moved: boolean; pan: boolean } | null = null;
    let marker: { x: number; y: number; until: number } | null = null;
    const roomPins: { x: number; y: number; id: string; name: string }[] = [];
    const drawn = new Set<string>();
    const hits: { x: number; y: number; k: number; sid: number }[] = [];
    const placed: { x: number; y: number }[] = [];
    const show = (key: string, text: string, x: number, y: number, kind: string) => {
      if (!frame || x < 18 || y < 16 || x > frame.width - 18 || y > frame.height - 12) return;
      if (key.startsWith('r') && (y < 86 || y > frame.height - 86 || x < 46 || x > frame.width - 46)) return;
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
            if (key.startsWith('r')) actions.current.onRoom(key.slice(1));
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
      if (!self || !w || !h) return;
      const cam = camera.current;
      // Jumping to another room ends an exploratory pan. Keep the chosen zoom and viewing angle.
      if (Math.hypot(lastX - world.self.x, lastY - world.self.y) > 30) cam.panX = cam.panY = 0;
      lastX = world.self.x;
      lastY = world.self.y;
      const dark = mode.peek() === 'night';
      const layout = house.layout.peek(),
        decor = house.decor.peek();
      const map = `${A.MAP.ver}-${dark}`;
      const rebuild = lastLayout !== layout || lastDecor !== decor || map !== lastMap;
      const ratio = Math.min(cap, window.devicePixelRatio || 1, Math.sqrt(3200000 / (w * h)));
      const speaking = mesh.speaking.peek();
      const people = [...house.ents.values()].filter((p) => !isLevel(p.zone));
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
      if (!rebuild && state === lastState) return;
      lastState = state;
      if (cv.width !== Math.round(w * ratio)) cv.width = Math.round(w * ratio);
      if (cv.height !== Math.round(h * ratio)) cv.height = Math.round(h * ratio);
      if (rebuild) {
        const scene = new Geometry();
        buildOffice(scene, layout, decor, dark);
        gl.build(scene);
        picks = scene.picks.filter((p) => Number.isFinite(p.min[0]));
        lastLayout = layout;
        lastDecor = decor;
        lastMap = map;
        roomPins.length = 0;
        for (const r of layout.rooms) {
          roomPins.push({
            x: (r.x + r.w / 2) * TILE,
            y: (r.y + 2) * TILE,
            id: roomZone(r.id),
            name: r.priv && r.owner ? plateText(r) : r.name || `ห้อง ${r.id}`,
          });
        }
        for (const z of A.ZONES)
          if (z.id === 'whisper' || z.id === 'meet')
            roomPins.push({ id: z.id, x: z.r[0] + z.r[2] / 2, y: z.r[1], name: z.name });
      }
      frame = cam.frame(world.self.x, world.self.y, w, h);
      hits.length = 0;
      placed.length = 0;
      drawn.clear();
      actors.reset();
      drawOfficeDoors(actors, world.officeDoors);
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
        if (frame!.avatarVisible(figure.x, figure.y)) {
          // Spread-out silhouettes are ephemeral camera-space copies.
          const paint = offset ? drawAvatar : cachedAvatar;
          paint(actors, figure, user.look, user.uid, !sid, talking);
        }
        const line = actor.say && actor.say.until > now ? actor.say.text : user.name;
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
        const pos = frame.project(pin.x, pin.y, 22);
        if (!pos || pos.k < 0.56) continue;
        const locked =
          pin.id === 'whisper'
            ? people.some((p) => p.zone === 'whisper' && p.lock)
            : house.viewOf(pin.id)?.locked || layout.rooms.some((r) => roomZone(r.id) === pin.id && r.locked);
        show(`r${pin.id}`, `${locked ? '🔒 ' : ''}${pin.name}`, pos.x, pos.y, 'office-room');
      }
      for (const [key, tag] of tags)
        if (!drawn.has(key)) {
          tag.remove();
          tags.delete(key);
        }
      if (marker) actors.cylinder(marker.x, marker.y, 0.6, 3, 0.65, '#574dea');
      gl.paint(frame, actors, dark);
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
        world.activateAt(point.x, point.y, e, pickOffice(frame, point, picks));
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
        <button type="button" aria-label="หมุนกล้องซ้าย" onClick={() => (camera.current.yaw -= Math.PI / 6)}>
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
        <button type="button" aria-label="หมุนกล้องขวา" onClick={() => (camera.current.yaw += Math.PI / 6)}>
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
