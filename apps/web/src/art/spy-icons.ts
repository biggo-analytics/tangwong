// The pixel icons of the หาสายลับ screens (9x9, the game's own format: art.js BM, a dark outline X plus a palette).
// They are drawn to SVG by art.js svgRows, so they stay crisp at any size and take no emoji.
import * as A from './art.js';

export const PX: Record<string, { rows: string[]; pal: Record<string, string> }> = {
  ballot: {
    rows: [
      '..XXXXX..',
      '..XwwwX..',
      '..XwkwX..',
      'XXXXXXXXX',
      'XbbXXXbbX',
      'XbBbbbbBX',
      'XbbbbbbbX',
      'XBbbbbbbX',
      'XXXXXXXXX',
    ],
    pal: { X: '#343246', w: '#FFF8EC', k: '#C8372D', b: '#4C7FD6', B: '#3A62A8' },
  },
  magnifier: {
    rows: [
      '..XXXX...',
      '.XhhwwX..',
      'XhwwwwwX.',
      'XhwwwwwX.',
      'XwwwwwwX.',
      '.XwwwwX..',
      '..XXXXdX.',
      '.......dX',
      '........X',
    ],
    pal: { X: '#343246', w: '#BFE3F2', h: '#FFFFFF', d: '#8A5A2B' },
  },
  eye: {
    rows: [
      '..XXXXX..',
      '.XwwwwwX.',
      'XwwXXXwwX',
      'XwXkkkXwX',
      'XwXkhkXwX',
      'XwwXXXwwX',
      '.XwwwwwX.',
      '..XXXXX..',
      '.........',
    ],
    pal: { X: '#343246', w: '#FFF8EC', k: '#3A62A8', h: '#FFFFFF' },
  },
  eyeOff: {
    rows: [
      '.........',
      '.........',
      '..XXXXX..',
      '.XwwwwwX.',
      'XXXXXXXXX',
      '..X.X.X..',
      '.........',
      '.........',
      '.........',
    ],
    pal: { X: '#343246', w: '#FFF8EC' },
  },
  clock: {
    rows: [
      '..XXXXX..',
      '.XwwwwwX.',
      'XwwwXwwwX',
      'XwwwXwwwX',
      'XwwwXXXwX',
      'XwwwwwwwX',
      '.XwwwwwX.',
      '..XXXXX..',
      '.........',
    ],
    pal: { X: '#343246', w: '#FFF8EC' },
  },
  card: {
    rows: [
      '.XXXXXXX.',
      '.XwwwwwX.',
      '.XwXXXwX.',
      '.XwwwXwX.',
      '.XwwXXwX.',
      '.XwwwwwX.',
      '.XwwXwwX.',
      '.XwwwwwX.',
      '.XXXXXXX.',
    ],
    pal: { X: '#343246', w: '#FFF8EC' },
  },
  picture: {
    rows: [
      'XXXXXXXXX',
      'XssssssyX',
      'XssssssyX',
      'XsssXssyX',
      'XssXXXssX',
      'XgggXgggX',
      'XgggggggX',
      'XgggggggX',
      'XXXXXXXXX',
    ],
    pal: { X: '#343246', s: '#BFE3F2', y: '#F2C94C', g: '#6BAA5A' },
  },
};

/** The SVG markup of an icon by name (an empty string for an unknown name). */
export function pxSvg(name: string): string {
  const ic = PX[name];
  return ic ? A.svgRows(ic.rows, ic.pal) : '';
}
