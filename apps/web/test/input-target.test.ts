import { describe, expect, it } from 'vitest';
import { aimedAwayFromMap } from '../src/world/input-target';

function el(html: string, pick: string) {
  const host = document.createElement('div');
  host.innerHTML = html;
  document.body.append(host);
  return host.querySelector(pick);
}

describe('aimedAwayFromMap', () => {
  it('is true for a text box, the chat, a side panel and a dialog', () => {
    expect(aimedAwayFromMap(el('<textarea></textarea>', 'textarea'))).toBe(true);
    expect(aimedAwayFromMap(el('<input />', 'input'))).toBe(true);
    expect(aimedAwayFromMap(el('<div class="chat"><ol><li id="m">hi</li></ol></div>', '#m'))).toBe(true);
    expect(aimedAwayFromMap(el('<aside class="side"><button id="b">x</button></aside>', '#b'))).toBe(true);
    expect(aimedAwayFromMap(el('<div role="dialog"><p id="p">x</p></div>', '#p'))).toBe(true);
    expect(aimedAwayFromMap(el('<div contenteditable="true"><b id="c">x</b></div>', '#c'))).toBe(true);
  });

  it('is false for the map, the page and anything that is not an element', () => {
    expect(aimedAwayFromMap(el('<main class="world"><canvas id="cv"></canvas></main>', '#cv'))).toBe(false);
    expect(aimedAwayFromMap(el('<div contenteditable="false"><i id="n">x</i></div>', '#n'))).toBe(false);
    expect(aimedAwayFromMap(document.body)).toBe(false);
    expect(aimedAwayFromMap(window)).toBe(false);
    expect(aimedAwayFromMap(null)).toBe(false);
  });
});
