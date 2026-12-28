import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { HOUSE_THEMES } from '@tangwong/protocol';
import { expect, it } from 'vitest';

/** Linear sRGB relative luminance, shifted for the contrast ratio. */
function light(hex: string) {
  expect(hex).toMatch(/^#[a-f\d]{6}$/i);
  const [r, g, b] = hex
    .slice(1)
    .match(/../g)!
    .map((s) => {
      const c = Number.parseInt(s, 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! + 0.05;
}

it('keeps labels, choices and apply buttons readable in every theme by day and night', () => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(
    ['app', 'themes'].map((name) => readFileSync(join(__dirname, '../src/styles', `${name}.css`), 'utf8')).join('\n'),
  );
  const rules = new Map(
    Array.from(sheet.cssRules)
      .filter((r): r is CSSStyleRule => r instanceof CSSStyleRule)
      .map((r) => [r.selectorText, r.style]),
  );
  for (const night of [false, true]) {
    const root = night ? ':root[data-mode="night"]' : ':root';
    const accents = new Set<string>();
    for (const theme of HOUSE_THEMES) {
      const palette = rules.get(`${night ? `${root} ` : ''}.app[data-house-theme="${theme}"]`);
      const color = (token: string): string => {
        const value = (palette?.getPropertyValue(token) || rules.get(root)!.getPropertyValue(token)).trim();
        // the day fill is `var(--accent)`: resolve it in the same palette
        return value === 'var(--accent)' ? color('--accent') : value;
      };
      accents.add(color('--accent'));
      const check = (text: string, background: string) => {
        const a = light(color(text));
        const b = light(color(background));
        expect(Math.max(a, b) / Math.min(a, b), `${theme} ${root} ${text}/${background}`).toBeGreaterThanOrEqual(4.5);
      };
      check('--ink', '--card');
      check('--ink-2', '--bg');
      check('--accent', '--accent-soft');
      check('--accent-ink', '--accent-fill');
      if (palette) check('--ink-3', '--bg');
    }
    expect(accents.size).toBe(HOUSE_THEMES.length);
  }
});
