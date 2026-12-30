import './form.css';
import type { MyReport } from '@tangwong/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import { api, errorText } from '../../lib/api';
import { t } from '../../lib/i18n';
import { dragHasFiles, imagesFrom, pasteKey, touchOnly } from '../../lib/paste-images';
import {
  cachedReports,
  loadReportNews,
  markReportsSeen,
  myReports,
  reportNews,
  reportsChanged,
} from '../../lib/report-news';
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
  const [tab, setTab] = useState<'new' | 'mine'>('new');
  const [over, setOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const sending = useRef(false);
  const kept = useRef<Shot[]>([]);
  kept.current = shots;
  useEffect(
    () => () => {
      for (const s of kept.current) URL.revokeObjectURL(s.url);
    },
    [],
  );
  const pick = async (files: ArrayLike<File> | null) => {
    setError('');
    const room = REPORT_IMAGES - shots.length;
    const next: Shot[] = [];
    for (const file of Array.from(files ?? []).slice(0, room)) {
      try {
        const blob = await shrinkImage(file);
        next.push({ blob, url: URL.createObjectURL(blob) });
      } catch {
        setError(t('เปิดรูปนี้ไม่ได้ ลองเลือกรูปอื่น', 'That file is not a picture the browser can read.'));
      }
    }
    setShots((all) => [...all, ...next].slice(0, REPORT_IMAGES));
  };
  // Ctrl+V / ⌘+V while the new-report form is open attaches pictures from the clipboard. Text is left alone.
  const pickRef = useRef(pick);
  pickRef.current = pick;
  const formOpen = open && tab === 'new' && !receipt;
  useEffect(() => {
    if (!formOpen) return;
    const onPaste = (e: ClipboardEvent) => {
      if (busy || sending.current) return;
      const room = REPORT_IMAGES - kept.current.length;
      const files = imagesFrom(e.clipboardData, room);
      if (files.length === 0) return;
      e.preventDefault();
      void pickRef.current(files);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [formOpen, busy]);
  const full = shots.length >= REPORT_IMAGES;
  const key = pasteKey();
  return (
    <Modal
      open={open}
      onClose={() => {
        setReceipt('');
        setError('');
        onClose();
      }}
      title={t('แจ้งปัญหาหรือเสนอไอเดีย', 'Report an issue or suggest an idea')}
      size="sm"
      icon="help"
    >
      <div class="support-tabs" role="tablist" aria-label={t('แจ้งปัญหา', 'Reports')}>
        <button
          type="button"
          role="tab"
          id="support-tab-new"
          aria-selected={tab === 'new'}
          aria-controls="support-panel"
          class="btn"
          onClick={() => setTab('new')}
        >
          {t('แจ้งเรื่องใหม่', 'New report')}
        </button>
        <button
          type="button"
          role="tab"
          id="support-tab-mine"
          aria-selected={tab === 'mine'}
          aria-controls="support-panel"
          class="btn"
          onClick={() => setTab('mine')}
        >
          {t('เรื่องที่ฉันแจ้ง', 'My reports')}
          <NewDot />
        </button>
      </div>
      <div id="support-panel" role="tabpanel" aria-labelledby={`support-tab-${tab}`}>
        {tab === 'mine' ? (
          <Mine open={open} />
        ) : receipt ? (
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
                reportsChanged();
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
                <option value="feature">{t('ขอฟีเจอร์ใหม่', 'Request a feature')}</option>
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
              <fieldset
                class={`support-drop${over ? ' on' : ''}`}
                aria-label={t('พื้นที่แนบรูป', 'Picture drop area')}
                data-testid="support-drop"
                onDragOver={(e) => {
                  if (busy || full || !dragHasFiles(e.dataTransfer)) return;
                  e.preventDefault();
                  setOver(true);
                }}
                onDragLeave={() => setOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setOver(false);
                  if (busy) return;
                  void pick(imagesFrom(e.dataTransfer, REPORT_IMAGES - shots.length));
                }}
              >
                {shots.length > 0 && (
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
                )}
                <p class="support-drop-hint">
                  {full ? (
                    t(`แนบครบ ${REPORT_IMAGES} รูปแล้ว`, `All ${REPORT_IMAGES} pictures attached`)
                  ) : touchOnly() ? (
                    t(
                      'กดค้างในช่องรายละเอียดแล้วเลือก “วาง” หรือเลือกรูปด้านล่าง',
                      'Long-press the details box and choose Paste to attach a copied picture, or use the button below.',
                    )
                  ) : (
                    <>
                      {t('คัดลอกรูปแล้วกด', 'Copy a picture, then press')} <kbd>{key}</kbd>+<kbd>V</kbd>{' '}
                      {t('ในหน้าต่างนี้ได้เลย', 'in this window')}
                      <br />
                      {t('หรือลากรูปมาวางตรงนี้', 'or drag it here')}
                    </>
                  )}
                </p>
                {!full && (
                  <button type="button" class="btn" disabled={busy} onClick={() => fileInput.current?.click()}>
                    {t('เลือกรูปจากเครื่อง', 'Choose pictures')}
                  </button>
                )}
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/*"
                  multiple
                  hidden
                  disabled={busy}
                  aria-label={t('เลือกรูปที่จะแนบ', 'Choose pictures to attach')}
                  onChange={(e) => {
                    void pick(e.currentTarget.files);
                    e.currentTarget.value = '';
                  }}
                />
              </fieldset>
            </div>
            <p class="fine">
              {t(
                'ผู้ดูแลเห็นรายงานและรูปแนบ ระบบเก็บไว้ไม่เกิน 30 วัน ก่อนส่ง เครื่องคุณจะย่อรูปและลบข้อมูลตำแหน่ง อย่าส่งรหัสผ่าน ลิงก์เชิญ หรือข้อมูลส่วนตัว',
                'Operators can read reports and see attached pictures for up to 30 days. Pictures are shrunk on your device before sending and carry no location data. Omit passwords, invite links and personal data.',
              )}
            </p>
            {error && <p role="alert">{error}</p>}
            <button type="submit" class="btn primary" disabled={busy || !message.trim()}>
              {t('ส่งรายงาน', 'Send report')}
            </button>
          </form>
        )}
      </div>
    </Modal>
  );
}

const CATEGORY = {
  bug: ['การใช้งาน', 'Technical issue'],
  feature: ['ขอฟีเจอร์ใหม่', 'Feature request'],
  idea: ['ขอปรับปรุง', 'Improvement'],
  abuse: ['พฤติกรรมไม่เหมาะสม', 'Abuse'],
  privacy: ['ความเป็นส่วนตัว', 'Privacy'],
} as Record<string, [string, string]>;
const STATUS = {
  open: ['รอดำเนินการ', 'Waiting'],
  fixed: ['แก้แล้ว', 'Fixed'],
  wontfix: ['ไม่ดำเนินการ', 'Will not do'],
} as Record<string, [string, string]>;
const when = (at: number) =>
  new Date(at).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** A small red count for reports the team closed since this device last showed them. */
export function NewDot() {
  const n = reportNews.value;
  return n > 0 ? (
    <span class="support-dot" role="status" aria-label={t(`มีความคืบหน้าใหม่ ${n} เรื่อง`, `${n} report(s) updated`)}>
      {n}
    </span>
  ) : null;
}

/** The person's own reports with their result. The team's reply is plain text, never markup. */
function Mine({ open }: { open: boolean }) {
  const [list, setList] = useState<MyReport[] | null | undefined>(cachedReports() ?? undefined);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    api
      .myReports()
      .then(({ reports }) => {
        if (!alive) return;
        myReports.value = reports;
        setList(reports);
        markReportsSeen(reports);
      })
      .catch(() => alive && setList(null));
    return () => {
      alive = false;
    };
  }, [open]);
  if (list === undefined) return <p class="home-card">{t('กำลังโหลด…', 'Loading…')}</p>;
  if (list === null)
    return (
      <p class="home-card" role="alert">
        {t('อ่านรายการไม่ได้ ลองใหม่อีกครั้ง', 'Could not load the list. Try again.')}
      </p>
    );
  if (!list.length)
    return (
      <div class="home-card support-empty">
        <b>{t('ยังไม่เคยแจ้งเรื่อง', 'No reports yet')}</b>
        <p>{t('หลังส่งเรื่อง ดูเลขรับเรื่องและสถานะได้ที่นี่', 'After you send one, its number and status show here.')}</p>
      </div>
    );
  return (
    <div class="home-card support-mine">
      <ul>
        {list.map((r) => (
          <li key={r.id} class={`support-item is-${r.status}`}>
            <div class="support-item-top">
              <code>{r.id}</code>
              <span class="support-status">{t(...(STATUS[r.status] ?? STATUS.open!))}</span>
            </div>
            <div class="fine">
              {t(...(CATEGORY[r.category] ?? [r.category, r.category]))} · {t('แจ้งเมื่อ', 'Sent')} {when(r.created)}
              {r.closed ? ` · ${t('ปิดเมื่อ', 'Closed')} ${when(r.closed)}` : ''}
            </div>
            {r.status === 'open' && (
              <p class="fine">{t('ทีมงานรับเรื่องแล้ว ติดตามผลได้ที่นี่', 'We have it. Updates will show here.')}</p>
            )}
            {r.reply && (
              <p class="support-reply">
                <small>{t('ข้อความจากทีมงาน', 'From the team')}</small>
                {r.reply}
              </p>
            )}
            {!!r.replyImages && (
              <>
                <ul class="support-replyshots">
                  {Array.from({ length: r.replyImages }, (_, n) => (
                    <li key={n}>
                      <a
                        href={`/api/reports/${r.id}/reply-images/${n}`}
                        target="_blank"
                        rel="noopener"
                        aria-label={t(`เปิดรูปที่ ${n + 1} จากทีมงาน`, `Open picture ${n + 1} from the team`)}
                      >
                        <img src={`/api/reports/${r.id}/reply-images/${n}`} alt="" loading="lazy" />
                      </a>
                    </li>
                  ))}
                </ul>
                <div class="fine">
                  {t(
                    `รูปจากทีมงาน ${r.replyImages} รูป กดเพื่อดูขนาดเต็ม ลบพร้อมรายการเมื่อครบ 30 วัน`,
                    `${r.replyImages} picture(s) from the team. Tap to open. Deleted with the entry after 30 days.`,
                  )}
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
      <p class="fine">
        {t(
          'ระบบลบข้อความและรูปเมื่อปิดเรื่อง และลบรายการเมื่อครบ 30 วันนับจากวันที่แจ้ง',
          'Entries stay until the report is 30 days old, then are deleted. Your message and pictures are deleted when the team closes the report.',
        )}
      </p>
    </div>
  );
}

/** The home page's button, which opens the form. */
export function Support() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    void loadReportNews();
  }, []);
  return (
    <div class="centered">
      <button type="button" class="btn" onClick={() => setOpen(true)}>
        {t('แจ้งปัญหาหรือเสนอไอเดีย', 'Report an issue or suggest an idea')}
        <NewDot />
      </button>
      <SupportDialog open={open} onClose={() => setOpen(false)} />
    </div>
  );
}
