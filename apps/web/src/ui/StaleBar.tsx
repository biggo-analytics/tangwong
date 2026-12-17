import { staleBuild, staleBusy, staleHidden } from '../lib/stale-build';

/** A small floating notice: a newer version exists. It never reloads by itself; a call is not interrupted. */
export function StaleBar() {
  if (!staleBuild.value || staleHidden.value) return null;
  const busy = staleBusy.value;
  return (
    <div class="stale-bar" role="status" data-stale-build>
      <span>{busy ? '✨ มีเวอร์ชันใหม่ โหลดใหม่หลังวางสาย' : '✨ มีเวอร์ชันใหม่'}</span>
      <button type="button" class={`go${busy ? ' dim' : ''}`} onClick={() => location.reload()}>
        {busy ? 'โหลดเลย' : 'โหลดใหม่'}
      </button>
      <button type="button" class="x" aria-label="ซ่อน" onClick={() => (staleHidden.value = true)}>
        ✕
      </button>
    </div>
  );
}
