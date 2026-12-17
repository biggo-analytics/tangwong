/** The order the starter of a standup picks by tapping names: a list of uids, in the order they should speak. */

/** Tap a name: it joins the end of the order, or leaves it when it was already there (the others close up). */
export function toggleInOrder(order: readonly string[], uid: string): string[] {
  return order.includes(uid) ? order.filter((u) => u !== uid) : [...order, uid];
}

/** Drag a name from one place in the order to another. A place outside the list leaves it as it is. */
export function moveInOrder(order: readonly string[], from: number, to: number): string[] {
  if (from === to || from < 0 || to < 0 || from >= order.length || to >= order.length) return [...order];
  const next = [...order];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved!);
  return next;
}

/** Keep only the people who are still in the room (somebody may leave while the order is being picked). */
export function orderInRoom(order: readonly string[], here: ReadonlySet<string>): string[] {
  return order.filter((u) => here.has(u));
}
