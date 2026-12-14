/**
 * A new video can resize both the player and the floating stage in the same layout pass.
 * Read the final dimensions together next frame so moving the overlay cannot reenter ResizeObserver.
 */
export function observeShareSize(measure: () => void, ...elements: Element[]) {
  let frame: number | undefined;
  const ro = new ResizeObserver(() => {
    frame ??= requestAnimationFrame(() => {
      frame = undefined;
      measure();
    });
  });
  for (const el of elements) ro.observe(el);
  return () => {
    ro.disconnect();
    if (frame !== undefined) cancelAnimationFrame(frame);
  };
}
