import type { Look, Member } from '@tangwong/protocol';

/**
 * The member list is read when the house opens and again only when someone new shows up, so a name or look changed
 * since then is old in it, while the map (live people) and my own profile are current. Both feed the same shared
 * sprites: a screen that drew a person from the old list put the old look back on them for a moment. This gives the
 * list the newest name and look of everyone who is here, and of me. Returns the same array when nothing differs.
 */
export function freshMembers(
  members: Member[],
  live: Iterable<{ uid: string; name: string; look: Look }>,
  mine?: { uid: string; name: string; look: Look } | null,
): Member[] {
  const now = new Map<string, { name: string; look: Look }>();
  for (const p of live) now.set(p.uid, p);
  if (mine) now.set(mine.uid, mine);
  let changed = false;
  const next = members.map((m) => {
    const f = now.get(m.uid);
    if (!f || (f.name === m.name && JSON.stringify(f.look) === JSON.stringify(m.look))) return m;
    changed = true;
    return { ...m, name: f.name, look: f.look };
  });
  return changed ? next : members;
}
