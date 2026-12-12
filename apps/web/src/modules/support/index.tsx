import './form.css';
import { useRef, useState } from 'preact/hooks';
import { api, errorText } from '../../lib/api';
import { t } from '../../lib/i18n';
import { Modal } from '../../ui/common';

/** Reports are deliberate submissions. No page URL, logs or attachments are captured. */
export function Support() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [category, setCategory] = useState('bug');
  const [receipt, setReceipt] = useState('');
  const [error, setError] = useState('');
  const sending = useRef(false);
  return (
    <div class="centered">
      <button type="button" class="btn" onClick={() => setOpen(true)}>
        {t('แจ้งปัญหาหรือร้องเรียน', 'Report an issue')}
      </button>
      <Modal
        open={open}
        onClose={() => {
          setReceipt('');
          setError('');
          setOpen(false);
        }}
        title={t('แจ้งปัญหาหรือร้องเรียน', 'Report an issue')}
        size="sm"
        icon="help"
      >
        {receipt ? (
          <p class="home-card" role="status">
            {t('รับเรื่องแล้ว เลขที่', 'Report received')} {receipt}
          </p>
        ) : (
          <form
            class="home-card support-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (sending.current || !message.trim()) return;
              sending.current = true;
              setBusy(true);
              setError('');
              try {
                const { id } = await api.report(category, message.trim());
                setReceipt(id);
                setMessage('');
                setCategory('bug');
              } catch (e) {
                setError(errorText(e));
              } finally {
                sending.current = false;
                setBusy(false);
              }
            }}
          >
            <label class="field">
              {t('หมวดหมู่', 'Category')}
              <select
                name="category"
                value={category}
                onChange={(e) => setCategory(e.currentTarget.value)}
                disabled={busy}
              >
                <option value="bug">{t('การใช้งาน', 'Technical issue')}</option>
                <option value="abuse">{t('พฤติกรรมไม่เหมาะสม', 'Abuse')}</option>
                <option value="privacy">{t('ความเป็นส่วนตัว', 'Privacy')}</option>
              </select>
            </label>
            <label class="field">
              {t('รายละเอียด', 'Details')}
              <textarea
                required
                rows={4}
                disabled={busy}
                maxLength={600}
                value={message}
                onInput={(e) => setMessage(e.currentTarget.value)}
              />
            </label>
            <p class="fine">
              {t(
                'ผู้ดูแลจะอ่านรายงานนี้และเก็บไว้ไม่เกิน 30 วัน โปรดอย่าส่งรหัสผ่าน ลิงก์เชิญ หรือข้อมูลส่วนตัว',
                'Operators can read reports for up to 30 days. Omit passwords, invite links and personal data.',
              )}
            </p>
            {error && <p role="alert">{error}</p>}
            <button type="submit" class="btn primary" disabled={busy || !message.trim()}>
              {t('ส่งรายงาน', 'Send report')}
            </button>
          </form>
        )}
      </Modal>
    </div>
  );
}
