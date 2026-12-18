import { t } from '../lib/i18n';
import { reloadIn, staleBuild, staleBusy, staleHidden } from '../lib/stale-build';

/** A verified release takes precedence over a hidden or dismissible chunk failure. */
export function StaleBar() {
  const seconds = reloadIn.value;
  if (seconds)
    return (
      <div
        class="stale-bar"
        data-update-required
        role="status"
        style={{ width: 'max-content', whiteSpace: 'normal', borderRadius: 16, zIndex: 10000 }}
      >
        <span>
          {t(
            `จะโหลดรุ่นใหม่ใน ${seconds} วินาที บันทึกงานก่อน สายที่คุยอยู่จะตัด`,
            `Updating in ${seconds}s. Save your work. Calls will disconnect.`,
          )}
        </span>
        <button type="button" style={{ whiteSpace: 'nowrap', minHeight: 44 }} onClick={() => location.reload()}>
          {t('โหลดเลย', 'Reload now')}
        </button>
      </div>
    );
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
