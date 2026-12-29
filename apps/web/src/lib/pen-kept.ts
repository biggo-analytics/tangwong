/**
 * Screen-share lines that stay until erased ("ปากกาค้าง"). The server stores no ink, so the session keeps them while
 * the page is open: a view that is opened again shows them. Someone who joins or reconnects later does not see them.
 */
export interface KeptStroke {
  sid: number;
  id: number;
  col?: number;
  c: number[];
  ended: boolean;
}

/** By the sid of the person sharing. */
export type KeptInk = Map<number, KeptStroke[]>;

/** Enough for a long session of notes, and a bound on what one person can make everyone hold. */
export const KEPT_MAX = 500;

/** Drop the oldest lines that stay beyond the limit (fading ink goes by itself). */
export function capKept(list: { stay?: boolean }[]) {
  let extra = -KEPT_MAX;
  for (const k of list) if (k.stay) extra++;
  for (let i = 0; extra > 0 && i < list.length; )
    if (list[i]!.stay) {
      list.splice(i, 1);
      extra--;
    } else i++;
}

/** A batch of points of a line that stays. */
export function keepStroke(
  map: KeptInk,
  m: { sid: number; at: number; id: number; c: number[]; end?: boolean; col?: number },
) {
  const list = map.get(m.at) ?? [];
  map.set(m.at, list);
  let k = list.find((x) => x.sid === m.sid && x.id === m.id && !x.ended);
  if (!k) {
    k = { sid: m.sid, id: m.id, ...(m.col !== undefined ? { col: m.col } : {}), c: [], ended: false };
    list.push(k);
    if (list.length > KEPT_MAX) list.shift();
  }
  k.c.push(...m.c);
  k.ended = !!m.end;
}

/** `sid` erased what they drew over the share of `at`. */
export function eraseKept(map: KeptInk, at: number, sid: number) {
  const list = map.get(at);
  if (list)
    map.set(
      at,
      list.filter((k) => k.sid !== sid),
    );
}

/** `sid` left the house: their share and everything they drew go. */
export function forgetKept(map: KeptInk, sid: number) {
  map.delete(sid);
  for (const at of map.keys()) eraseKept(map, at, sid);
}
