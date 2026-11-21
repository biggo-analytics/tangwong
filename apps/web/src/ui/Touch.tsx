import { useRef, useState } from 'preact/hooks';
import type { World } from '../world/engine';

const RADIUS = 44;

/**
 * On-screen joystick for touch screens (CSS shows it only for coarse pointers without hover).
 * Drag from the base: direction and distance become an analog stick; pushing to the edge runs.
 * Keyboard and tap-to-walk keep working; this only adds a thumb-friendly way to move.
 */
export function Joystick({ world }: { world: World | null }) {
  const base = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0, active: false });
  const update = (e: PointerEvent) => {
    const r = base.current!.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2);
    let dy = e.clientY - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy);
    if (d > RADIUS) {
      dx = (dx / d) * RADIUS;
      dy = (dy / d) * RADIUS;
    }
    setKnob({ x: dx, y: dy, active: true });
    world?.setStick(dx / RADIUS, dy / RADIUS);
  };
  const release = () => {
    setKnob({ x: 0, y: 0, active: false });
    world?.setStick(0, 0);
  };
  return (
    <div
      ref={base}
      class={`joy${knob.active ? ' on' : ''}`}
      aria-hidden="true"
      onPointerDown={(e) => {
        e.preventDefault();
        try {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        } catch {
          // synthetic pointers cannot be captured
        }
        update(e);
      }}
      onPointerMove={(e) => knob.active && update(e)}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <i style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
    </div>
  );
}
