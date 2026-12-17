import type { Look, Member } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import { freshMembers } from '../src/lib/fresh-members';

const look = (shirt: number): Look => ({ skin: 1, hair: 1, style: 'short', shirt, pattern: 'none' });
const member = (uid: string, name: string, shirt: number): Member => ({
  uid,
  name,
  look: look(shirt),
  role: 'member',
  joined: 0,
});

describe('freshMembers', () => {
  it('takes the live look and name of whoever is here, and keeps the rest of the member', () => {
    const list = [member('a', 'ต้น', 1), member('b', 'แพรว', 2), member('c', 'มะลิ', 3)];
    const next = freshMembers(list, [{ uid: 'b', name: 'แพรวใหม่', look: look(9) }]);
    expect(next[1]).toEqual({ ...list[1], name: 'แพรวใหม่', look: look(9) });
    // people who are not here, and people who did not change, are the very same objects
    expect(next[0]).toBe(list[0]);
    expect(next[2]).toBe(list[2]);
  });

  it('takes my own profile, which is newer than the list', () => {
    const list = [member('a', 'ต้น', 1)];
    expect(freshMembers(list, [], { uid: 'a', name: 'ต้น', look: look(7) })[0]!.look).toEqual(look(7));
  });

  it('returns the same array when nothing differs, so nothing redraws', () => {
    const list = [member('a', 'ต้น', 1)];
    expect(freshMembers(list, [{ uid: 'a', name: 'ต้น', look: look(1) }], { uid: 'a', name: 'ต้น', look: look(1) })).toBe(
      list,
    );
  });

  it('does not add people the list does not have', () => {
    const list = [member('a', 'ต้น', 1)];
    expect(freshMembers(list, [{ uid: 'z', name: 'ใหม่', look: look(4) }])).toBe(list);
  });
});
