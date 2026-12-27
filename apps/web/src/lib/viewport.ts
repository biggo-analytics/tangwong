import { isAndroidApp } from './standalone';

/**
 * On browsers that only shrink the visual viewport for the on-screen keyboard,
 * keep the app and its fixed dialogs inside the visible rectangle. CSS handles
 * normal resizing and browser chrome. Never reflow the page to undo pinch zoom.
 */
export function watchViewport() {
  const viewport = window.visualViewport;
  // A WebView attached after navigation can resolve both vh and dvh to zero
  // even when innerHeight is correct. Keep its fixed shell in CSS pixels.
  const android = isAndroidApp();
  if (!viewport && !android) return;
  const style = document.documentElement.style;
  let frame: number | undefined;
  let lastHeight = 0;
  let lastTop = 0;
  let visible = 0;

  function update() {
    frame = undefined;
    if (viewport && Math.abs(viewport.scale - 1) > 0.01) return;
    const inset = viewport && viewport.height > 0 && viewport.height < window.innerHeight - 1;
    const height = inset ? Math.round(viewport.height) : android ? window.innerHeight : 0;
    const top = inset ? Math.max(0, Math.round(viewport.offsetTop)) : 0;
    if (height !== lastHeight) style.setProperty('--app-height', height ? `${height}px` : '');
    if (top !== lastTop) style.setProperty('--app-top', top ? `${top}px` : '');
    lastHeight = height;
    lastTop = top;

    // WKWebView can shrink the entire window after focus, leaving no visual inset.
    // Recheck only on shrink, so scrolling by hand never pulls the user back.
    const before = visible;
    visible = height || window.innerHeight;
    const field = document.activeElement;
    if (visible < before && field?.matches('input,textarea,[contenteditable=true]')) {
      const box = field.getBoundingClientRect();
      if (box.height > 0 && box.height < visible && (box.top < top || box.bottom > top + visible))
        field.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    }
  }

  const schedule = () => {
    frame ??= requestAnimationFrame(update);
  };
  update();
  viewport?.addEventListener('resize', schedule);
  viewport?.addEventListener('scroll', schedule);
  window.addEventListener('resize', schedule);
  return () => {
    viewport?.removeEventListener('resize', schedule);
    viewport?.removeEventListener('scroll', schedule);
    window.removeEventListener('resize', schedule);
    if (frame !== undefined) cancelAnimationFrame(frame);
    style.removeProperty('--app-height');
    style.removeProperty('--app-top');
  };
}
