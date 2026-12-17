import type { ComponentType } from 'preact';
import { lazy, Suspense } from 'preact/compat';
import { markStale } from './stale-build';

/** A deployment can replace a chunk before an open tab first needs it. Offer a fresh page without reloading a live call automatically. */
export function lazyScreen<P extends object>(
  name: string,
  load: () => Promise<ComponentType<P>>,
  cancel?: (props: P) => void,
  presentation: 'page' | 'panel' = 'page',
): ComponentType<P> {
  const container = presentation === 'panel' ? 'px loading-panel' : 'center-page screen-loading';
  const Screen = lazy(() =>
    load().then(
      (component) => ({ default: component }),
      () => {
        markStale();
        return {
          default: (props: P) => (
            <div class={container}>
              <p role="alert">โหลด{name}ไม่สำเร็จ กรุณาตรวจสอบการเชื่อมต่อ</p>
              {cancel && (
                <button type="button" class="btn" onClick={() => cancel(props)}>
                  กลับบ้าน
                </button>
              )}
              <button type="button" class="btn primary" onClick={() => location.reload()}>
                โหลดใหม่
              </button>
            </div>
          ),
        };
      },
    ),
  );
  return (props) => (
    <Suspense
      fallback={
        <div class={container} role="status">
          กำลังโหลด{name}…
          {presentation === 'panel' && cancel && (
            <button class="btn sm" type="button" onClick={() => cancel(props)}>
              ปิด
            </button>
          )}
        </div>
      }
    >
      <Screen {...props} />
    </Suspense>
  );
}
