import { describe, expect, it } from 'vitest';
import { HOUSE_THEMES, houseTheme } from '../src';

describe('house theme compatibility', () => {
  it('recognises every preset and shows the classic house for an old or a newer unknown theme', () => {
    for (const id of HOUSE_THEMES) expect(houseTheme(id)).toBe(id);
    for (const id of [undefined, null, 'future', 'constructor', [], {}]) expect(houseTheme(id)).toBe('classic');
  });
});
