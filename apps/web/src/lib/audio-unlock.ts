/**
 * Browsers keep an AudioContext suspended until the person has touched the page, and Safari only lets one start from
 * inside a touch or key handler. The effect sounds are made lazily, so a call (a poke) that was the first sound of a
 * page load made its context outside any gesture and rang into a context that never ran.
 * Open the context on the first touch, click or key press, and again after any later one that finds it stopped
 * (the system may interrupt it). Returns the stop function.
 */
export const armAudioUnlock = (sfx: { ctx(): { state: string } | null }): (() => void) => {
  const events = ['pointerdown', 'touchend', 'click', 'keydown'] as const;
  const open = () => {
    // creating the context here, inside the gesture, is what lets it run; a context that already runs needs nothing
    sfx.ctx();
  };
  for (const e of events) addEventListener(e, open, { capture: true, passive: true });
  return () => {
    for (const e of events) removeEventListener(e, open, { capture: true });
  };
};
