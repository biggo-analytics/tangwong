import { afterEach, expect, it } from 'vitest';
import { pressSideTab, readSideFold, saveSideFold } from '../src/lib/side-fold';

afterEach(() => localStorage.clear());

it('is open by default and remembers a fold per device', () => {
  expect(readSideFold()).toBe(false);
  saveSideFold(true);
  expect(readSideFold()).toBe(true);
  saveSideFold(false);
  expect(readSideFold()).toBe(false);
});

it('folds on the open tab icon, unfolds on it again, and opens on another tab while folded', () => {
  expect(pressSideTab('ห้อง', 'ห้อง', false)).toEqual({ tab: 'ห้อง', folded: true });
  expect(pressSideTab('ห้อง', 'ห้อง', true)).toEqual({ tab: 'ห้อง', folded: false });
  expect(pressSideTab('ห้อง', 'วงเกม', true)).toEqual({ tab: 'วงเกม', folded: false });
  expect(pressSideTab('ห้อง', 'วงเกม', false)).toEqual({ tab: 'วงเกม', folded: false });
});
