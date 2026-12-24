import { t } from '../lib/i18n';
import { navigate } from '../lib/store';
import { Icon } from './common';
import { Dlg } from './GameInvite';

/** "ออกจากบ้านนี้?": asked before the buttons that go back to the house list, since they also end the call. */
export function LeaveConfirm(p: { onClose: () => void }) {
  const title = t('ออกจากบ้านนี้?', 'Leave this house?');
  return (
    <Dlg label={title} onClose={p.onClose}>
      <div class="gi-av">
        <Icon name="door" />
      </div>
      <h4>{title}</h4>
      <p>
        {t(
          'กลับไปหน้ารายการบ้าน ไมค์ กล้อง และการแชร์จอจะปิด เพื่อนในบ้านจะเห็นว่าคุณออกไปแล้ว',
          'You go back to the list of houses. Your mic, camera and screen share turn off, and your friends see that you left.',
        )}
      </p>
      <div class="gi-row">
        <button type="button" class="gi-btn" data-initial-focus onClick={p.onClose}>
          {t('อยู่ต่อ', 'Stay')}
        </button>
        <button
          type="button"
          class="gi-btn danger"
          onClick={() => {
            p.onClose();
            navigate('/');
          }}
        >
          {t('ออกจากบ้าน', 'Leave')}
        </button>
      </div>
    </Dlg>
  );
}
