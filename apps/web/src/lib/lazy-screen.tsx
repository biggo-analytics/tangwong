import type { ComponentType } from 'preact';
import { lazy, Suspense } from 'preact/compat';

/** A deployment can replace a chunk before an open tab first needs it. Offer a fresh page without reloading a live call automatically. */
export function lazyScreen<P extends object>(
  name: string,
  load: () => Promise<ComponentType<P>>,
  cancel?: (props: P) => void,
): ComponentType<P> {
  const Screen = lazy(() =>
    load().then(
      (component) => ({ default: component }),
      () => ({
        default: (props: P) => (
          <div class="center-page screen-loading">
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
      }),
    ),
  );
  return (props) => (
    <Suspense
      fallback={
        <div class="center-page screen-loading" role="status">
          กำลังโหลด{name}…
        </div>
      }
    >
      <Screen {...props} />
    </Suspense>
  );
}
