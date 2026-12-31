/**
 * Is this key for something other than the map: the field the person is typing in, or a window open on top? What listens for
 * keys on the whole page (the map, the fridge menu) asks this first and leaves such a key alone.
 */
export function keyElsewhere(e: Event): boolean {
  const t = e.target as HTMLElement | null;
  return (
    (!!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) ||
    !!document.querySelector('.modal-wrap:not([hidden])')
  );
}
