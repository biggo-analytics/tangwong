import { signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';

/**
 * How many things that open over the map (a card on a person or a desk, the house call, a meeting room) are open now.
 * The floating music picture cannot go under them (they live inside the map), so it hides itself while any is open.
 */
export const covering = signal(0);

/** Call this in a component that opens over the map: it counts as open from its first render until it goes away. */
export function useCoversMusic() {
  useEffect(() => {
    covering.value++;
    return () => {
      covering.value--;
    };
  }, []);
}
