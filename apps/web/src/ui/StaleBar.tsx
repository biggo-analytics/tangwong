import { staleBuild, staleBusy, staleHidden } from '../lib/stale-build';
import { isNativeApp } from '../lib/standalone';
import { Icon } from './common';

/** Native clients defer disruptive updates until the call and device capture have ended. */
export function StaleBar() {
  if (!staleBuild.value || staleHidden.value) return null;
  const busy = staleBusy.value;
  const defer = busy && isNativeApp();
  return (
    <div class="stale-bar" role="status" data-stale-build>
      <span>
        <Icon name="sparkle" />{' '}
        {defer ? 'มีเวอร์ชันใหม่ อัปเดตได้เมื่อคุยเสร็จ' : busy ? 'มีเวอร์ชันใหม่ โหลดใหม่หลังวางสาย' : 'มีเวอร์ชันใหม่'}
      </span>
      {!defer && (
        <button type="button" class={`go${busy ? ' dim' : ''}`} onClick={() => location.reload()}>
          {busy ? 'โหลดเลย' : 'โหลดใหม่'}
        </button>
      )}
      <button type="button" class="x" aria-label="ซ่อน" onClick={() => (staleHidden.value = true)}>
        ✕
      </button>
    </div>
  );
}
