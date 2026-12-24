import { useLayoutEffect, useRef } from 'preact/hooks';
import { api } from '../lib/api';
import { clock, day } from '../lib/util';
import { viewer } from '../lib/viewer';
import { Icon, trapTab } from './common';

/** The picture viewer: a dark page-wide overlay over everything, with ‹ › through the pictures of the same conversation. */
export function ImageViewer() {
  const v = viewer.value;
  const box = useRef<HTMLDivElement>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const open = v !== null;
  const close = () => {
    const back = viewer.value?.opener;
    viewer.value = null;
    if (back?.isConnected) back.focus({ preventScroll: true });
  };
  const go = (d: number) => {
    const s = viewer.value;
    if (!s) return;
    const i = s.index + d;
    if (i >= 0 && i < s.images.length) viewer.value = { ...s, index: i };
  };
  useLayoutEffect(() => {
    if (!open) return;
    // capture phase: while the viewer is open its keys are not seen by the thread or modal handlers underneath
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Tab' && box.current) {
        e.stopImmediatePropagation();
        trapTab(box.current, e);
        return;
      }
      if (e.key !== 'Escape' && e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === 'Escape') close();
      else go(e.key === 'ArrowLeft' ? -1 : 1);
    };
    // Accept the first key as soon as the dialog takes focus, before the first paint.
    addEventListener('keydown', key, true);
    box.current?.focus({ preventScroll: true });
    return () => removeEventListener('keydown', key, true);
  }, [open]);
  if (!v) return null;
  const cur = v.images[v.index]!;
  const n = v.images.length;
  const href = api.fileUrl(cur.house, cur.file.id);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: backdrop is not a control
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape handler covers keyboard users
    <div
      class="imgv"
      onClick={(e) => {
        if (e.target === e.currentTarget || (e.target as HTMLElement).classList.contains('imgv-stage')) close();
      }}
    >
      <div ref={box} tabIndex={-1} class="imgv-box" role="dialog" aria-modal="true" aria-label="ดูรูป">
        <header class="imgv-head">
          <span class="imgv-who">
            <b>{cur.who}</b> · {day(cur.at)} {clock(cur.at)}
          </span>
          {n > 1 && <span class="imgv-pos">{`${v.index + 1}/${n}`}</span>}
          <a
            class="btn sm"
            href={api.fileUrl(cur.house, cur.file.id, true)}
            download={cur.file.name}
            aria-label="ดาวน์โหลด"
          >
            ดาวน์โหลด
          </a>
          <button type="button" class="icon-btn" aria-label="ปิด" onClick={close}>
            <Icon name="close" />
          </button>
        </header>
        <div
          class="imgv-stage"
          style={{ touchAction: 'pan-y' }}
          onPointerDown={(e) => {
            swipe.current = { x: e.clientX, y: e.clientY };
          }}
          onPointerUp={(e) => {
            const s = swipe.current;
            swipe.current = null;
            if (!s || e.pointerType === 'mouse') return;
            const dx = e.clientX - s.x;
            if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.clientY - s.y) * 1.5) go(dx < 0 ? 1 : -1);
          }}
          onPointerCancel={() => {
            swipe.current = null;
          }}
        >
          {v.index > 0 && (
            <button type="button" class="imgv-nav prev" aria-label="รูปก่อนหน้า" onClick={() => go(-1)}>
              ‹
            </button>
          )}
          <img key={cur.file.id} src={href} alt={cur.file.name} draggable={false} />
          {v.index < n - 1 && (
            <button type="button" class="imgv-nav next" aria-label="รูปถัดไป" onClick={() => go(1)}>
              ›
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
