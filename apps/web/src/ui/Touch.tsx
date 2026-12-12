import { useEffect, useRef } from 'preact/hooks';
import type { World } from '../world/engine';

type Drag = { id: number; x: number; y: number; radius: number };

/** The map handles tap-to-walk and the keyboard separately from this analog stick. */
export function Joystick({ world }: { world: World | null }) {
  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLElement>(null);
  const drag = useRef<Drag | null>(null);

  // Measure only at the start of a gesture. Move the thumb without rerendering on each pointer event.
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || !knob.current) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    const scale = Math.max(d.radius, Math.hypot(dx, dy));
    const x = dx / scale;
    const y = dy / scale;
    knob.current.style.transform = `translate(${x * d.radius}px, ${y * d.radius}px)`;
    world?.setStick(x, y);
  };
  const release = () => {
    if (!drag.current) return;
    drag.current = null;
    base.current?.classList.remove('on');
    knob.current?.style.removeProperty('transform');
    world?.setStick(0, 0);
  };
  const end = (e: PointerEvent) => {
    if (drag.current?.id === e.pointerId) release();
  };
  useEffect(() => {
    window.addEventListener('blur', release);
    window.addEventListener('resize', release);
    document.addEventListener('visibilitychange', release);
    return () => {
      window.removeEventListener('blur', release);
      window.removeEventListener('resize', release);
      document.removeEventListener('visibilitychange', release);
      release();
    };
  }, [world]);

  return (
    <div
      ref={base}
      class="joy"
      aria-hidden="true"
      onPointerDown={(e) => {
        if (drag.current || e.button !== 0) return;
        e.preventDefault();
        const el = e.currentTarget;
        const r = el.getBoundingClientRect();
        if (!r.width) return;
        drag.current = { id: e.pointerId, x: r.left + r.width / 2, y: r.top + r.height / 2, radius: r.width * 0.4 };
        el.classList.add('on');
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          // Synthetic events have no live pointer to capture.
        }
        move(e);
      }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
    >
      <i ref={knob} />
    </div>
  );
}
