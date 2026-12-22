import { afterEach, expect, it } from 'vitest';
import { readSideFold, saveSideFold } from '../src/lib/side-fold';

afterEach(() => localStorage.clear());

it('is open by default and remembers a fold per device', () => {
  expect(readSideFold()).toBe(false);
  saveSideFold(true);
  expect(readSideFold()).toBe(true);
  saveSideFold(false);
  expect(readSideFold()).toBe(false);
});
