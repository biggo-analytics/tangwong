import { describe, expect, it } from 'vitest';
import { dragHasFiles, imagesFrom } from '../src/lib/paste-images';

const file = (name: string, type: string, body = name) => new File([body], name, { type });
const data = (files: File[], items: { kind: string; file: File | null }[] = []) =>
  ({
    files,
    items: items.map((i) => ({ kind: i.kind, type: i.file?.type ?? 'text/plain', getAsFile: () => i.file })),
  }) as unknown as DataTransfer;

describe('imagesFrom', () => {
  it('takes pictures from files and ignores everything else', () => {
    const png = file('a.png', 'image/png');
    expect(imagesFrom(data([png, file('n.txt', 'text/plain')]), 3)).toEqual([png]);
  });

  it('finds pictures that only appear as items of kind file, once each', () => {
    const png = file('a.png', 'image/png');
    const same = file('a.png', 'image/png');
    const jpg = file('b.jpg', 'image/jpeg');
    const got = imagesFrom(
      data(
        [png],
        [
          { kind: 'file', file: same },
          { kind: 'file', file: jpg },
          { kind: 'string', file: null },
        ],
      ),
      3,
    );
    expect(got).toEqual([png, jpg]);
  });

  it('a text-only paste gives nothing (so the page leaves it alone)', () => {
    expect(imagesFrom(data([], [{ kind: 'string', file: null }]), 3)).toEqual([]);
    expect(imagesFrom(null, 3)).toEqual([]);
  });

  it('never returns more than the room left', () => {
    const many = [1, 2, 3, 4, 5].map((n) => file(`p${n}.png`, 'image/png', `x${n}`));
    expect(imagesFrom(data(many), 3)).toHaveLength(3);
    expect(imagesFrom(data(many), 1)).toHaveLength(1);
    expect(imagesFrom(data(many), 0)).toEqual([]);
  });
});

it('dragHasFiles is true only for a drag carrying files', () => {
  expect(dragHasFiles({ types: ['Files'] } as unknown as DataTransfer)).toBe(true);
  expect(dragHasFiles({ types: ['text/plain'] } as unknown as DataTransfer)).toBe(false);
  expect(dragHasFiles(null)).toBe(false);
});
