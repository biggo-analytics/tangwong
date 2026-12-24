import { expect, it } from 'vitest';
import { markCurrentDay } from '../src/ui/DayLine';

const rect = (top: number) => ({ top }) as DOMRect;
function list(tops: number[], listTop = 0) {
  const ul = document.createElement('ul');
  ul.getBoundingClientRect = () => rect(listTop);
  for (const top of tops) {
    const li = document.createElement('li');
    li.className = 'dayline';
    li.getBoundingClientRect = () => rect(top);
    ul.append(li);
  }
  return ul;
}
const marked = (ul: HTMLElement) => [...ul.children].map((li) => li.hasAttribute('data-current'));

it('marks only the last day pill that has reached the top', () => {
  expect(
    marked(
      (() => {
        const ul = list([-400, -120, 6, 300]);
        markCurrentDay(ul);
        return ul;
      })(),
    ),
  ).toEqual([false, false, true, false]);
});

it('marks none while the first pill is still below the top, and moves the mark as the list scrolls', () => {
  const ul = list([40, 400]);
  markCurrentDay(ul);
  expect(marked(ul)).toEqual([false, false]);
  (ul.children[0] as HTMLElement).getBoundingClientRect = () => rect(-300);
  (ul.children[1] as HTMLElement).getBoundingClientRect = () => rect(2);
  markCurrentDay(ul);
  expect(marked(ul)).toEqual([false, true]);
});
