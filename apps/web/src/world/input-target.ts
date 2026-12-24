/** Where an input is aimed at something other than the map: a text box, a panel, a dialog. The map does not change because of it. */
const OFF_MAP =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"]), dialog, [role="dialog"], .chat, .side';

export function aimedAwayFromMap(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(OFF_MAP) !== null;
}
