import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { clearPersonVolumes, personPercent } from '../src/lib/person-volume';
import { PersonVolume, PersonVolumeTag } from '../src/ui/PersonVolume';

const root = document.createElement('div');
beforeEach(() => {
  localStorage.clear();
  clearPersonVolumes();
  document.body.append(root);
});
afterEach(() => {
  act(() => render(null, root));
  root.remove();
});

it('starts at 50%, moves the level at once and offers to put it back to 50% only when changed', () => {
  act(() =>
    render(
      <>
        <PersonVolume uid="amy" name="เอมี่" />
        <PersonVolumeTag uid="amy" />
      </>,
      root,
    ),
  );
  const range = root.querySelector<HTMLInputElement>('input[type="range"]')!;
  expect(range.getAttribute('aria-label')).toBe('ความดังเสียงของ เอมี่');
  expect(range.value).toBe('50');
  expect(root.textContent).toContain('เฉพาะเครื่องนี้ คนอื่นไม่เห็น');
  expect(root.textContent).not.toContain('คืนค่า 50%');
  expect(root.querySelector('.pvol-tag')).toBeNull();
  act(() => {
    range.value = '80';
    range.dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(personPercent('amy')).toBe(80);
  expect(root.querySelector('output')?.textContent).toBe('80%');
  expect(root.querySelector('.pvol-tag')?.textContent).toBe('80%');
  act(() => {
    [...root.querySelectorAll('button')].find((b) => b.textContent === 'คืนค่า 50%')!.click();
  });
  expect(personPercent('amy')).toBe(50);
  expect(root.querySelector('.pvol-tag')).toBeNull();
});
