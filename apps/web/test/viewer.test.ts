import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { describe, expect, it } from 'vitest';
import { imagesOf, isPlainClick, openViewer, viewer } from '../src/lib/viewer';
import { ImageViewer } from '../src/ui/ImageViewer';

const f = (id: string, type: string) => ({ id, name: id, type, size: 1, uid: 'u', by: 'u', at: 1 });
const who = (m: { uid: string }) => `n-${m.uid}`;

describe('picture viewer', () => {
  const msgs = [
    { uid: 'a', at: 1 },
    { uid: 'b', at: 2, file: f('p1', 'image/png') },
    { uid: 'a', at: 3, file: f('d1', 'application/pdf') },
    { uid: 'a', at: 4, file: f('p2', 'image/jpeg') },
  ];
  it('keeps only the pictures, in message order', () => {
    const g = imagesOf('h', msgs, who);
    expect(g.map((x) => x.file.id)).toEqual(['p1', 'p2']);
    expect(g[0]).toMatchObject({ house: 'h', who: 'n-b', at: 2 });
  });
  it('opens on the clicked picture, or alone when it is not in the list', () => {
    const g = imagesOf('h', msgs, who);
    openViewer(g, 'p2', g[0]!, null);
    expect(viewer.value?.index).toBe(1);
    const lone = { house: 'h', file: f('x', 'image/png'), who: 'z', at: 9 };
    openViewer(g, 'x', lone, null);
    expect(viewer.value).toMatchObject({ index: 0, images: [lone] });
  });
  it('handles the first arrow at dialog focus and releases the keyboard on unmount', () => {
    const host = document.createElement('div');
    const images = imagesOf('h', msgs, who);
    const arrow = () => new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
    document.body.append(host);
    try {
      openViewer(images, 'p1', images[0]!, null);
      host.addEventListener('focusin', (event) => event.target?.dispatchEvent(arrow()), { once: true });
      act(() => render(h(ImageViewer, {}), host));
      expect(viewer.value?.index).toBe(1);
      act(() => render(null, host));
      expect(window.dispatchEvent(arrow())).toBe(true);
    } finally {
      act(() => render(null, host));
      viewer.value = null;
      host.remove();
    }
  });
  it('only a plain left click opens the viewer', () => {
    const e = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };
    expect(isPlainClick(e)).toBe(true);
    expect(isPlainClick({ ...e, ctrlKey: true })).toBe(false);
    expect(isPlainClick({ ...e, button: 1 })).toBe(false);
  });
});
