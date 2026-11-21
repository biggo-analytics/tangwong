/** Pieces of the table settings that do not depend on any game. Game-specific rules live in src/games/<id>. */

/** "ลงต่อตา 5–100 ชิป · เวลาคิดต่อตา 20 วินาที": what changed, for the toast players see. */
export function changeText(before: [string, string][], after: [string, string][], max = 3): string {
  const was = new Map(before);
  const diff = after.filter(([k, v]) => was.get(k) !== v).map(([k, v]) => `${k} ${v}`);
  return diff.length > max ? `${diff.slice(0, max).join(' · ')} และอื่น ๆ` : diff.join(' · ');
}
