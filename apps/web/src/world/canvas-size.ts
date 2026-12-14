/**
 * Assigning even the current dimension clears a canvas. On rotation shrink the short side first
 * so the browser never has to fit a square the size of the screen's long side.
 */
export function resizeCanvas(
  canvas: HTMLCanvasElement,
  size: Pick<DOMRectReadOnly, 'width' | 'height'>,
  ratio = 1,
): boolean {
  if (size.width <= 0 || size.height <= 0) return false;
  const width = Math.max(1, Math.round(size.width * ratio));
  const height = Math.max(1, Math.round(size.height * ratio));
  if (canvas.width === width && canvas.height === height) return false;
  if (canvas.height > height) canvas.height = height;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height < height) canvas.height = height;
  return true;
}
