import { useEffect, useRef, useState } from 'preact/hooks';

type FsElement = HTMLElement & { webkitRequestFullscreen?: () => void };
type FsDocument = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void };

const currentFs = () => {
  const d = document as FsDocument;
  return d.fullscreenElement ?? d.webkitFullscreenElement ?? null;
};

/**
 * Full screen for one element: the browser's real Fullscreen API (webkit-prefixed on older Safari), so the picture
 * fills the whole monitor. Where an element cannot go full screen (iPhone Safari has no such API for non-video
 * elements) it falls back to a CSS overlay over the viewport; `fallback` tells the caller so it can add a class.
 * The state follows `fullscreenchange`, so Esc (the browser's own exit) keeps the buttons right.
 */
export function useFullscreen() {
  const ref = useRef<HTMLElement>(null);
  const [native, setNative] = useState(false);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const sync = () => setNative(!!ref.current && currentFs() === ref.current);
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('webkitfullscreenchange', sync);
    };
  }, []);

  // the browser handles Esc itself in real full screen; the CSS overlay needs us to do it
  useEffect(() => {
    if (!fallback) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setFallback(false);
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, [fallback]);

  const exit = () => {
    setFallback(false);
    const d = document as FsDocument;
    if (ref.current && currentFs() === ref.current) {
      if (d.exitFullscreen) void d.exitFullscreen().catch(() => undefined);
      else d.webkitExitFullscreen?.();
    }
  };

  const enter = async () => {
    const el = ref.current as FsElement | null;
    if (!el) return;
    try {
      if (el.requestFullscreen) await el.requestFullscreen();
      else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
      else setFallback(true);
    } catch {
      setFallback(true);
    }
  };

  const full = native || fallback;
  return { ref, full, fallback, enter, exit, toggle: () => (full ? exit() : void enter()) };
}
