import type { MonitorReportPage } from '@tangwong/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Head, Pending, stamp, useReading } from './MonitorKit';

const categories: Record<string, string> = {
  bug: 'การใช้งาน',
  feature: 'ขอฟีเจอร์ใหม่',
  abuse: 'พฤติกรรมไม่เหมาะสม',
  privacy: 'ความเป็นส่วนตัว',
  idea: 'ขอปรับปรุง',
};
export const REPLY_LIMIT = 300;
type Pick = { id: string; n: number; count: number } | null;

/** The reports waiting for an operator: read them, open their pictures, and close each with a result and a short reply. */
export function Reports({ denied }: { denied: () => void }) {
  const [trail, setTrail] = useState<string[]>([]);
  const [revision, setRevision] = useState(0);
  const after = trail[trail.length - 1] ?? '';
  const page = useReading<MonitorReportPage>(`reports${after ? `?after=${encodeURIComponent(after)}` : ''}`, {
    revision,
    denied,
  });
  const [photo, setPhoto] = useState<Pick>(null);
  const [closing, setClosing] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const reload = () => setRevision((n) => n + 1);
  return (
    <section class="mon-section" id="reports" aria-labelledby="reports-title">
      <Head
        id="reports-title"
        title="รายงานจากผู้ใช้"
        note="เรื่องที่ยังไม่ปิด เรียงเก่าสุดก่อน หน้าละ 25 เรื่อง เมื่อปิดเรื่อง ข้อความและรูปจะถูกลบทันที ผู้แจ้งจะเห็นสถานะและข้อความตอบกลับจนครบ 30 วันนับจากวันที่แจ้ง"
      >
        <button type="button" class="mon-btn is-quiet" onClick={reload}>
          รีเฟรช
        </button>
      </Head>
      <p class="mon-alert is-warn" role="note">
        ข้อความและรูปในรายงานเป็นข้อมูลจากภายนอก อย่ากดลิงก์ที่ไม่รู้จัก
      </p>
      {notice && (
        <p role="status" class="mon-note">
          {notice}
        </p>
      )}
      {page === undefined && <Pending failed={false} />}
      {page === null && <Pending failed />}
      {page && !page.reports.length && <p class="mon-empty">ไม่มีเรื่องค้าง</p>}
      {page?.reports.map((r) => (
        <article class="mon-card mon-report" key={r.id} aria-label={`รายงาน ${r.id}`}>
          <div class="mon-report-top">
            <code>{r.id}</code>
            <span class={`mon-cat is-${r.category}`}>{categories[r.category] ?? r.category}</span>
            <time dateTime={new Date(r.created).toISOString()}>{stamp.format(r.created)}</time>
            <span class="mon-note-inline">รูป {r.images}</span>
          </div>
          <p class="mon-report-text">{r.message}</p>
          {r.images > 0 && (
            <div class="mon-shots">
              {Array.from({ length: r.images }, (_, n) => (
                <button
                  type="button"
                  class="mon-shot"
                  key={n}
                  aria-label={`เปิดรูปที่ ${n + 1} ของรายงาน ${r.id}`}
                  onClick={() => setPhoto({ id: r.id, n, count: r.images })}
                >
                  <img src={`/api/monitor/reports/${r.id}/images/${n}`} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          )}
          <div class="mon-report-foot">
            <button type="button" class="mon-btn is-quiet" onClick={() => setClosing(r.id)}>
              แก้แล้ว / ปิดเรื่อง
            </button>
          </div>
        </article>
      ))}
      {page && (
        <div class="mon-pager">
          <span>
            {page.pending
              ? `${page.pending} เรื่องค้างทั้งหมด${trail.length ? ` · หน้า ${trail.length + 1}` : ''}`
              : 'ไม่มีเรื่องค้าง'}
          </span>
          <span class="mon-tools">
            <button
              type="button"
              class="mon-btn is-quiet"
              disabled={!trail.length}
              onClick={() => setTrail(trail.slice(0, -1))}
            >
              ก่อนหน้า
            </button>
            <button
              type="button"
              class="mon-btn is-quiet"
              disabled={!page.next}
              onClick={() => page.next && setTrail([...trail, page.next])}
            >
              หน้าถัดไป
            </button>
          </span>
        </div>
      )}
      <Viewer photo={photo} onChange={setPhoto} />
      <Closer
        id={closing}
        done={(text) => {
          setClosing(null);
          if (text) setNotice(text);
          reload();
        }}
        denied={denied}
      />
    </section>
  );
}

/** A native modal dialog opened while `show` is set; Escape and its own buttons close it. */
function useDialog(show: boolean, close: () => void) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (show && !d.open) d.showModal();
    if (!show && d.open) d.close();
  }, [show]);
  return { ref, onClose: close };
}

function Viewer({ photo, onChange }: { photo: Pick; onChange: (p: Pick) => void }) {
  const dialog = useDialog(!!photo, () => onChange(null));
  return (
    <dialog class="mon-dialog" aria-labelledby="mon-photo-title" {...dialog}>
      {photo && (
        <div class="mon-dialog-body">
          <h3 id="mon-photo-title">
            รูปที่ {photo.n + 1} จาก {photo.count} · รายงาน <code>{photo.id}</code>
          </h3>
          <div class="mon-photo">
            <img src={`/api/monitor/reports/${photo.id}/images/${photo.n}`} alt={`รูปที่ ${photo.n + 1} ของรายงาน`} />
          </div>
          <div class="mon-dialog-acts">
            <button
              type="button"
              class="mon-btn is-quiet"
              disabled={photo.n === 0}
              onClick={() => onChange({ ...photo, n: photo.n - 1 })}
            >
              ก่อนหน้า
            </button>
            <button
              type="button"
              class="mon-btn is-quiet"
              disabled={photo.n >= photo.count - 1}
              onClick={() => onChange({ ...photo, n: photo.n + 1 })}
            >
              ถัดไป
            </button>
            <button type="button" class="mon-btn" onClick={() => onChange(null)}>
              ปิด
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}

function Closer({ id, done, denied }: { id: string | null; done: (notice: string) => void; denied: () => void }) {
  const [status, setStatus] = useState<'fixed' | 'wontfix'>('fixed');
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialog = useDialog(!!id, () => done(''));
  useEffect(() => {
    if (id) {
      setStatus('fixed');
      setReply('');
      setError('');
    }
  }, [id]);
  const close = async () => {
    if (!id || busy) return;
    setBusy(true);
    setError('');
    try {
      const r = await fetch(`/api/monitor/reports/${id}/close`, {
        method: 'POST',
        redirect: 'manual',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, reply: reply.trim() }),
      });
      if ([0, 401, 403].includes(r.status)) return denied();
      if (r.ok) return done(`ปิดเรื่อง ${id} แล้ว`);
      if (r.status === 404) return done(`ไม่พบเรื่อง ${id} อาจถูกปิดไปแล้ว`);
      setError('ปิดเรื่องไม่สำเร็จ ตรวจรายการแล้วลองใหม่');
    } catch {
      setError('ยังยืนยันผลไม่ได้ โปรดรีเฟรชรายการก่อนสั่งซ้ำ');
    } finally {
      setBusy(false);
    }
  };
  return (
    <dialog class="mon-dialog" aria-labelledby="mon-close-title" {...dialog}>
      {id && (
        <div class="mon-dialog-body">
          <h3 id="mon-close-title">
            ปิดเรื่อง <code>{id}</code>
          </h3>
          <fieldset class="mon-opts">
            <legend>ผลของเรื่องนี้</legend>
            <label>
              <input
                type="radio"
                name="report-status"
                checked={status === 'fixed'}
                onChange={() => setStatus('fixed')}
              />{' '}
              แก้แล้ว
            </label>
            <label>
              <input
                type="radio"
                name="report-status"
                checked={status === 'wontfix'}
                onChange={() => setStatus('wontfix')}
              />{' '}
              ไม่ดำเนินการ
            </label>
          </fieldset>
          <label class="mon-field">
            ข้อความถึงผู้แจ้ง (ไม่บังคับ)
            <textarea
              rows={3}
              maxLength={REPLY_LIMIT}
              value={reply}
              placeholder="เช่น แก้ในเวอร์ชันล่าสุดแล้ว ลองรีเฟรชหน้าอีกครั้ง"
              onInput={(e) => setReply(e.currentTarget.value)}
            />
          </label>
          <p class="mon-note-inline mon-count">
            {reply.length} / {REPLY_LIMIT}
          </p>
          <p class="mon-note">
            ข้อความและรูปที่แนบจะถูกลบทันที ย้อนกลับไม่ได้ ผู้แจ้งจะเห็นสถานะและข้อความตอบกลับนี้ อย่าใส่ข้อมูลส่วนตัวของใคร
          </p>
          {error && (
            <p role="alert" class="mon-alert is-warn">
              {error}
            </p>
          )}
          <div class="mon-dialog-acts">
            <button type="button" class="mon-btn is-quiet" onClick={() => done('')}>
              ยกเลิก
            </button>
            <button type="button" class="mon-btn is-danger" disabled={busy} onClick={close}>
              {busy ? 'กำลังปิด…' : 'ปิดเรื่องและลบข้อความ'}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
