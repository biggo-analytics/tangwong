/**
 * The pictures in a paste or drop. Looks at `files` and at the `items` of kind file (some browsers fill only one of
 * them), keeps image/* only, and returns at most `room` of them. Text is never touched.
 */
export function imagesFrom(data: Pick<DataTransfer, 'files' | 'items'> | null | undefined, room: number): File[] {
  const out: File[] = [];
  if (!data || room <= 0) return out;
  const seen = (f: File) => out.some((o) => o === f || (o.name === f.name && o.size === f.size && o.type === f.type));
  const take = (f: File | null) => {
    if (f?.type.startsWith('image/') && !seen(f) && out.length < room) out.push(f);
  };
  for (const f of Array.from(data.files ?? [])) take(f);
  for (const it of Array.from(data.items ?? [])) if (it.kind === 'file') take(it.getAsFile());
  return out;
}

/** True when a drag carries files (so the picture area lights up only for those). */
export const dragHasFiles = (data: DataTransfer | null | undefined) =>
  !!data && Array.from(data.types ?? []).includes('Files');

/** ⌘ on Apple devices, Ctrl elsewhere. */
export function pasteKey(): '⌘' | 'Ctrl' {
  const p = typeof navigator === 'undefined' ? '' : `${navigator.platform ?? ''} ${navigator.userAgent ?? ''}`;
  return /Mac|iPhone|iPad|iPod/i.test(p) ? '⌘' : 'Ctrl';
}

/** A phone or tablet with no mouse or keyboard to press a paste shortcut on. */
export function touchOnly(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches;
}
