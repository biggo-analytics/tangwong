import type { ComponentProps } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { useCoversMusic } from '../lib/cover';

type Props = ComponentProps<'div'> & {
  at: { x: number; y: number };
  beside?: boolean;
};

/** Anchor to a tap in screen coordinates, staying inside the map and clear of the toolbar. */
export function MapCard({ at: { x, y }, beside, class: cls, ...props }: Props) {
  useCoversMusic();
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const card = ref.current;
    const map = card?.closest('.world');
    if (!card || !map) return;
    const dock = map.querySelector('.dock');
    const place = () => {
      const host = map.getBoundingClientRect();
      const bottom = (dock?.getBoundingClientRect().top ?? host.bottom) - host.top - 8;
      const { width, height } = card.getBoundingClientRect();
      const left = x - host.left - (beside ? 0 : width / 2);
      const tap = y - host.top;
      // Flip above a seat when needed so a second tap still reaches it.
      const below = tap + (beside ? 0 : 14);
      const above = tap - height - 14;
      const top = below + height > bottom && above >= 8 ? above : below;
      card.style.left = `${Math.max(8, Math.min(left, host.width - width - 8))}px`;
      card.style.top = `${Math.max(8, Math.min(top, bottom - height))}px`;
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(map);
    observer.observe(card);
    return () => observer.disconnect();
  }, [x, y, beside]);
  return <div {...props} ref={ref} class={`map-card ${cls}`} />;
}
