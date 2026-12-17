/**
 * Where a name tag (or any label over a head) of width `w` starts so that it stays on the screen: `x` is where it would
 * start centred on the person, `cw` the screen width and `margin` the space kept at each edge. A person who is
 * themselves off the screen (their tag may be cut by the edge, as they are) is left where they are. A tag wider than
 * the screen starts at the margin.
 */
export function fitTag(x: number, w: number, cw: number, margin: number, cx: number): number {
  if (cx < 0 || cx > cw) return x;
  return Math.max(margin, Math.min(x, cw - w - margin));
}
