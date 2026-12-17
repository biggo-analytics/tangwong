import type { ComponentChildren, ComponentType } from 'preact';
import { lazy, Suspense } from 'preact/compat';
import { markStale } from './stale-build';

/** The little text shown while a part of the app that loads on demand is on its way. */
export const Loading = () => <p class="muted">กำลังโหลด…</p>;

/**
 * A component that loads its own chunk the first time it is drawn: `lazyOf(() => import('./X').then((m) => m.X))`.
 * It is used like the component itself; until the chunk arrives it shows `fallback` (the loading text by default).
 */
export function lazyOf<P>(
  load: () => Promise<ComponentType<P>>,
  fallback: ComponentChildren = <Loading />,
): ComponentType<P> {
  // a failed fetch (a newer build replaced the file under this open tab) shows nothing and offers a fresh page
  const Lazy = lazy(() =>
    load().then(
      (c) => ({ default: c }),
      () => {
        markStale();
        return { default: (() => null) as unknown as ComponentType<P> };
      },
    ),
  );
  // biome-ignore lint/suspicious/noExplicitAny: forwards whatever props the wrapped component takes
  return (props: any) => (
    <Suspense fallback={fallback}>
      <Lazy {...props} />
    </Suspense>
  );
}
