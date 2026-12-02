import { DESK_TOP, deskTopWidth } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import { DECOR_BY_ID } from '../src/art/decor';

describe('the pieces that may lie on a desk top', () => {
  it('every one is in the catalog, as wide as the server thinks, and draws over the desk', () => {
    for (const [id, , w] of DESK_TOP) {
      const d = DECOR_BY_ID.get(id);
      expect(d, id).toBeDefined();
      expect(d!.w, id).toBe(w);
      expect(d!.top, id).toBe(true);
    }
  });
  it('the PC sets and other things of the ready-made rooms are known too', () => {
    for (const id of ['pc-setup-2', 'pc-printer-setup-2', 'monitor-black', 'desk-phone']) {
      expect(deskTopWidth(id), id).toBe(DECOR_BY_ID.get(id)!.w);
    }
  });
});
