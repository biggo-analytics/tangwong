import type { ColorCueRules } from '@tangwong/games';
import { lazyOf } from '../../lib/lazy';

export const WAY_NAMES = { type: 'พิมพ์', say: 'พูด' } as const;

export const colorCueLines = (r: ColorCueRules): [string, string][] => [
  ['วิธีใบ้', WAY_NAMES[r.way]],
  ['แต้มเป้า', `${r.goal} แต้ม`],
];

export const colorCueSummary = (r: ColorCueRules) => `${WAY_NAMES[r.way]} · เป้า ${r.goal} แต้ม · ไม่ใช้ชิป`;

/** The settings form, the same two rows as the table's own set-up. It loads when first opened. */
export const ColorCueForm = lazyOf(() => import('./Setup').then((m) => m.ColorCueForm));
