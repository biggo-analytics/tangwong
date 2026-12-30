// The pictures of the areas (ADR 0053), 24 x 24 in strokes: the window and the button draw them as SVG, the map on its canvas.
import type { AreaIcon } from '@tangwong/protocol';

export const AREA_STROKES: Record<AreaIcon | 'home', string> = {
  home: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6',
  sprout: 'M12 21v-9M12 12C12 8 9 6 4 6c0 4 3 6 8 6M12 12c0-5 3-8 8-8 0 5-3 8-8 8',
  car: 'M4 16v-4l2-5h12l2 5v4zM4 12h16M6 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0M14 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  sword: 'M14 4h6v6L9 21l-3-3zM6 14l4 4M3 21l3-3',
  ball: 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M3 12h18M12 3c4 4 4 14 0 18M12 3c-4 4-4 14 0 18',
  tree: 'M12 3L6 12h3l-4 6h14l-4-6h3zM12 18v3',
  star: 'M12 3l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2-5.6-3.2-5.6 3.2 1.3-6.2L3 9.5l6.3-.7z',
  flag: 'M6 21V4M6 5h12l-3 4 3 4H6',
};
