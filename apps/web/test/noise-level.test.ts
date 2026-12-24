import { beforeEach, expect, it } from 'vitest';
import { loadNoiseLevel, saveNoiseLevel } from '../src/lib/noise-level';

beforeEach(() => localStorage.clear());

it('defaults to ปกติ for everyone and keeps an old "off" as ปิด', () => {
  expect(loadNoiseLevel()).toBe('normal');
  localStorage.setItem('tw-ns', 'true');
  expect(loadNoiseLevel()).toBe('normal');
  localStorage.setItem('tw-ns', 'false');
  expect(loadNoiseLevel()).toBe('off');
});

it('saves the level, keeps tw-ns in step, and prefers the level over the old key', () => {
  saveNoiseLevel('strong');
  expect(loadNoiseLevel()).toBe('strong');
  expect(localStorage.getItem('tw-ns')).toBe('true');
  saveNoiseLevel('off');
  expect(localStorage.getItem('tw-ns')).toBe('false');
  localStorage.setItem('tw-ns', 'false');
  localStorage.setItem('tw-ns-level', '"normal"');
  expect(loadNoiseLevel()).toBe('normal');
  localStorage.setItem('tw-ns-level', '"loud"');
  expect(loadNoiseLevel()).toBe('off');
});
