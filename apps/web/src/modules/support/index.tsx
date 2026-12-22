import './form.css';
import { useEffect, useRef, useState } from 'preact/hooks';
import { api, errorText } from '../../lib/api';
import { t } from '../../lib/i18n';
import { REPORT_IMAGES, shrinkImage } from '../../lib/shrink-image';
import { Modal } from '../../ui/common';

interface Shot {
  blob: Blob;
  url: string;
}

/**
 * The report form. Reports are deliberate submissions: no page URL or logs are captured, and a picture goes only when
 * the person picks it (up to three, shrunk in the browser first).
 */
export function SupportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [category, setCategory] = useState('bug');
  const [receipt, setReceipt] = useState('');
  const [lost, setLost] = useState(0);
  const [error, setError] = useState('');
  const [shots, setShots] = useState<Shot[]>([]);
  const sending = useRef(false);
  const kept = useRef<Shot[]>([]);
  kept.current = shots;
  useEffect(
    () => () => {
      for (const s of kept.current) URL.revokeObjectURL(s.url);
    },
    [],
  );
  const pick = async (files: FileList | null) => {
    setError('');
    const room = REPORT_IMAGES - shots.length;
    const next: Shot[] = [];
    for (const file of Array.from(files ?? []).slice(0, room)) {
      try {
        const blob = await shrinkImage(file);
        next.push({ blob, url: URL.createObjectURL(blob) });
      } catch {
        setError(t('ใช้ไฟล์นี้ไม่ได้ เลือกรูปภาพ', 'That file is not a picture the browser can read.'));
      }
    }
    setShots((all) => [...all, ...next].slice(0, REPORT_IMAGES));
  };
  return (
    <Modal
      open={open}
      onClose={() => {
        setReceipt('');
        setError('');
        onClose();
      }}
      title={t('แจ้งปัญหาหรือร้องเรียน', 'Report an issue')}
      size="sm"
      icon="help"
    >
      {receipt ? (
        <div class="home-card" role="status">
          <p>
            {t('รับเรื่องแล้ว เลขที่', 'Report received')} {receipt}
          </p>
          {lost > 0 && <p>{t(`แนบรูปไม่สำเร็จ ${lost} รูป`, `${lost} picture(s) could not be attached.`)}</p>}
        </div>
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
              let failed = 0;
              for (const s of shots) await api.reportImage(id, s.blob).catch(() => failed++);
              setLost(failed);
              setReceipt(id);
              setMessage('');
              setCategory('bug');
              setShots([]);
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
              <option value="idea">{t('ขอปรับปรุง', 'Suggest an improvement')}</option>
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
          <div class="field">
            <span>{t(`แนบรูป (ไม่เกิน ${REPORT_IMAGES} รูป)`, `Pictures (up to ${REPORT_IMAGES})`)}</span>
            <ul class="support-shots">
              {shots.map((s, i) => (
                <li key={s.url}>
                  <img src={s.url} alt={t(`รูปที่ ${i + 1}`, `Picture ${i + 1}`)} />
                  <button
                    type="button"
                    class="btn sm"
                    disabled={busy}
                    aria-label={t(`เอารูปที่ ${i + 1} ออก`, `Remove picture ${i + 1}`)}
                    onClick={() => {
                      URL.revokeObjectURL(s.url);
                      setShots(shots.filter((x) => x !== s));
                    }}
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
            {shots.length < REPORT_IMAGES && (
              <input
                type="file"
                accept="image/*"
                multiple
                disabled={busy}
                aria-label={t('เลือกรูปที่จะแนบ', 'Choose pictures to attach')}
                onChange={(e) => {
                  void pick(e.currentTarget.files);
                  e.currentTarget.value = '';
                }}
              />
            )}
          </div>
          <p class="fine">
            {t(
              'ผู้ดูแลจะอ่านรายงานและดูรูปที่แนบ และเก็บไว้ไม่เกิน 30 วัน รูปจะถูกย่อในเครื่องคุณก่อนส่งและไม่มีข้อมูลตำแหน่ง โปรดอย่าส่งรหัสผ่าน ลิงก์เชิญ หรือข้อมูลส่วนตัว',
              'Operators can read reports and see attached pictures for up to 30 days. Pictures are shrunk on your device before sending and carry no location data. Omit passwords, invite links and personal data.',
            )}
          </p>
          {error && <p role="alert">{error}</p>}
          <button type="submit" class="btn primary" disabled={busy || !message.trim()}>
            {t('ส่งรายงาน', 'Send report')}
          </button>
        </form>
      )}
    </Modal>
  );
}

/** The home page's button, which opens the form. */
export function Support() {
  const [open, setOpen] = useState(false);
  return (
    <div class="centered">
      <button type="button" class="btn" onClick={() => setOpen(true)}>
        {t('แจ้งปัญหาหรือร้องเรียน', 'Report an issue')}
      </button>
      <SupportDialog open={open} onClose={() => setOpen(false)} />
    </div>
  );
}
