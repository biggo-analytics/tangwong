import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { lazyOf } from '../lib/lazy';

const HowToSheet = lazyOf(() => import('./HowToSheet').then((m) => m.HowToSheet), null);

/** A วิธีเล่น button that opens the short rules of one game. */
export function HowToButton(p: { game: string; class: string; children: ComponentChildren }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" class={p.class} title="วิธีเล่น" aria-label="วิธีเล่น" onClick={() => setOpen(true)}>
        {p.children}
      </button>
      {open && <HowToSheet game={p.game} onClose={() => setOpen(false)} />}
    </>
  );
}
