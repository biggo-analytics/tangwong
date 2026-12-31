import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { FRIDGE, fridgeMove } from '../art/fridge';
import { HELD } from '../art/held';
import { keyElsewhere } from '../lib/key-target';
import type { World } from '../world/engine';
import './fridge-menu.css';

const SHEET = new URL('../art/pack/held.png', import.meta.url).href;

/**
 * What to take from a placed fridge: a small card at the bottom of the map with a row for each thing in it (the pack's own icon at
 * twice its size, so the pixels stay sharp). Arrows move, E or Enter takes it, Esc closes; a click takes a row too. While it is open it
 * takes those keys before the house does, so the character does not walk off and E does not open anything else. Keys for the chat or for
 * a window on top are not its own. The engine closes it when the person leaves the fridge.
 */
export function FridgeMenu({ world }: { world: World }) {
  const [at, setAt] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const cur = useRef(0);
  cur.current = at;
  useLayoutEffect(() => {
    root.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (keyElsewhere(e)) return;
      // Enter on the close button (reached with Tab) presses it, and is not the house's key for the chat as well
      if (e.key === 'Enter' && (e.target as Element).closest?.('.fridge-x')) return e.stopPropagation();
      const k = e.code === 'KeyE' ? 'Enter' : e.key;
      if (k === 'Escape') world.closeFridge();
      else if (k === 'Enter') {
        if (e.repeat) return stop(e);
        world.takeFromFridge(FRIDGE[cur.current]!.id);
      } else if (k.startsWith('Arrow')) setAt((i) => fridgeMove(i, k));
      else return;
      stop(e);
    };
    // capture phase on the window: before the house's and the map's own key handlers
    addEventListener('keydown', onKey, true);
    return () => removeEventListener('keydown', onKey, true);
  }, [world]);
  return (
    <div class="fridge-menu" role="dialog" aria-label="ตู้เย็น" ref={root} tabIndex={-1}>
      <div class="fridge-head">
        <b>ตู้เย็น</b>
        <span>เลือกของที่จะหยิบ</span>
        <button type="button" class="fridge-x" aria-label="ปิด" onClick={() => world.closeFridge()}>
          <svg
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linecap="round"
            aria-hidden="true"
          >
            <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
          </svg>
        </button>
      </div>
      <div class="fridge-list" role="listbox" aria-label="ของในตู้เย็น">
        {FRIDGE.map((f, i) => {
          const cell = (HELD as readonly string[]).indexOf(f.id);
          return (
            <button
              type="button"
              key={f.id}
              id={`fridge-${f.id}`}
              role="option"
              aria-selected={i === at}
              class="fridge-row"
              // a move, not an enter: opening under a mouse that rests must not choose the row beneath it
              onMouseMove={() => setAt(i)}
              onFocus={() => setAt(i)}
              onClick={() => world.takeFromFridge(f.id)}
            >
              <span class="fridge-tile">
                <span
                  class="fridge-ic"
                  style={{
                    backgroundImage: `url(${SHEET})`,
                    backgroundPosition: `${-(cell % 8) * 20}px ${-Math.floor(cell / 8) * 20}px`,
                  }}
                />
              </span>
              {f.th}
            </button>
          );
        })}
      </div>
      <p class="fridge-keys">
        <span>
          <kbd>↑</kbd> <kbd>↓</kbd> <kbd>←</kbd> <kbd>→</kbd> เลือก
        </span>
        <span>
          <kbd>E</kbd> หรือ <kbd>Enter</kbd> หยิบ
        </span>
        <span>
          <kbd>Esc</kbd> ปิด
        </span>
      </p>
    </div>
  );
}

function stop(e: KeyboardEvent) {
  e.preventDefault();
  e.stopPropagation();
}
