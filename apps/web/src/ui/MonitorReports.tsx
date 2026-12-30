import type { MonitorReportPage } from '@tangwong/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import { imagesFrom, pasteKey, touchOnly } from '../lib/paste-images';
import { REPORT_IMAGE_BYTES, shrinkImage } from '../lib/shrink-image';
import { Head, Pending, stamp, useReading } from './MonitorKit';

const categories: Record<string, string> = {
  bug: 'การใช้งาน',
  feature: 'ขอฟีเจอร์ใหม่',
  abuse: 'พฤติกรรมไม่เหมาะสม',
  privacy: 'ความเป็นส่วนตัว',
  idea: 'ขอปรับปรุง',
};
export const REPLY_LIMIT = 300;
/** Most pictures on a reply. */
export const REPLY_IMAGES = 2;
type Shot = { blob: Blob; url: string };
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
        note="เรื่องค้าง เรียงเก่าสุดก่อน หน้าละ 25 เรื่อง เมื่อปิดเรื่อง ระบบจะลบข้อความและรูปทันที ผู้แจ้งยังเห็นสถานะและคำตอบจนครบ 30 วันนับจากวันที่แจ้ง"
      >
        <button type="button" class="mon-btn is-quiet" onClick={reload}>
          รีเฟรช
        </button>
      </Head>
      <p class="mon-alert is-warn" role="note">
        ข้อความและรูปมาจากผู้แจ้ง อย่าเปิดลิงก์ที่ไม่รู้จัก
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
  const [shots, setShots] = useState<Shot[]>([]);
  const [working, setWorking] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const dialog = useDialog(!!id, () => done(''));
  const drop = (list: Shot[]) => {
    for (const s of list) URL.revokeObjectURL(s.url);
  };
  // the previews are object URLs: let go of them when the dialog changes report or closes
  const kept = useRef<Shot[]>([]);
  kept.current = shots;
  // the report on screen now: a picture still being shrunk when the operator opens another report must not land there
  const shown = useRef(id);
  shown.current = id;
  useEffect(() => {
    drop(kept.current);
    setShots([]);
    if (id) {
      setStatus('fixed');
      setReply('');
      setError('');
    }
  }, [id]);
  useEffect(() => () => drop(kept.current), []);
  const pick = async (files: ArrayLike<File> | null) => {
    const room = REPLY_IMAGES - kept.current.length;
    const chosen = Array.from(files ?? []).slice(0, room);
    if (!chosen.length) return;
    const report = shown.current;
    setWorking(true);
    setError('');
    const added: Shot[] = [];
    try {
      for (const f of chosen) {
        const blob = await shrinkImage(f);
        if (blob.size > REPORT_IMAGE_BYTES) throw new Error('image_too_large');
        added.push({ blob, url: URL.createObjectURL(blob) });
      }
      if (shown.current !== report) return drop(added);
      setShots((now) => [...now, ...added]);
    } catch {
      drop(added);
      if (shown.current === report) setError('แนบรูปนี้ไม่ได้ ลองรูปอื่น (รองรับไฟล์รูปทั่วไป)');
    } finally {
      setWorking(false);
      if (picker.current) picker.current.value = '';
    }
  };
  // Ctrl+V / ⌘V anywhere in the open dialog (the text box included) attaches pictures from the clipboard; plain text is left alone
  const pickRef = useRef(pick);
  pickRef.current = pick;
  const locked = useRef(false);
  locked.current = busy || working;
  useEffect(() => {
    if (!id) return;
    const onPaste = (e: ClipboardEvent) => {
      const any = imagesFrom(e.clipboardData, REPLY_IMAGES);
      if (any.length === 0) return;
      e.preventDefault();
      if (locked.current) return;
      const room = REPLY_IMAGES - kept.current.length;
      if (room <= 0) return setError('แนบได้ไม่เกิน 2 รูป');
      void pickRef.current(any.slice(0, room));
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [id]);
  const close = async () => {
    if (!id || busy) return;
    setBusy(true);
    setError('');
    try {
      const meta = JSON.stringify({ status, reply: reply.trim() });
      // with pictures it is one multipart request, so a failure leaves the report open and the operator can retry
      let init: RequestInit;
      if (shots.length) {
        const form = new FormData();
        form.set('meta', meta);
        for (const [n, s] of shots.entries()) form.append('image', s.blob, `reply-${n + 1}.jpg`);
        init = { method: 'POST', redirect: 'manual', body: form };
      } else {
        init = { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/json' }, body: meta };
      }
      const r = await fetch(`/api/monitor/reports/${id}/close`, init);
      if ([0, 401, 403].includes(r.status)) return denied();
      if (r.ok) return done(`ปิดเรื่อง ${id} แล้ว`);
      if (r.status === 404) return done(`ไม่พบเรื่อง ${id} อาจถูกปิดไปแล้ว`);
      if (r.status === 429) return setError('พื้นที่เก็บรูปเต็ม ลองปิดโดยไม่แนบรูป หรือลองใหม่ภายหลัง');
      setError('ปิดเรื่องไม่สำเร็จ ตรวจรายการแล้วลองใหม่');
    } catch {
      setError('ยังยืนยันผลไม่ได้ โหลดรายการใหม่ก่อนสั่งซ้ำ');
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
          <div class="mon-attach">
            <div class="mon-attach-row">
              <input
                ref={picker}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(e) => void pick(e.currentTarget.files)}
              />
              <button
                type="button"
                class="mon-btn is-quiet"
                disabled={busy || working || shots.length >= REPLY_IMAGES}
                onClick={() => picker.current?.click()}
              >
                แนบรูป
              </button>
              <span class="mon-note-inline">
                แนบแล้ว {shots.length} / {REPLY_IMAGES} รูป
              </span>
            </div>
            {!touchOnly() && <p class="mon-note-inline">หรือวางรูปด้วย {pasteKey()}V</p>}
            {shots.length > 0 && (
              <ul class="mon-thumbs">
                {shots.map((s, n) => (
                  <li key={s.url} class="mon-thumb">
                    <img src={s.url} alt={`รูปที่ ${n + 1}`} />
                    <button
                      type="button"
                      aria-label="ลบรูป"
                      disabled={busy}
                      onClick={() => {
                        URL.revokeObjectURL(s.url);
                        setShots(shots.filter((x) => x !== s));
                      }}
                    >
                      <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
                        <path d="M2 2l8 8M10 2l-8 8" fill="none" stroke="currentColor" stroke-width="1.6" />
                      </svg>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p class="mon-note">
            ระบบจะลบข้อความและรูปของผู้แจ้งทันที กู้คืนไม่ได้ ผู้แจ้งจะเห็นสถานะ คำตอบ และรูปที่แนบนี้จนครบ 30 วันนับจากวันที่แจ้ง
            อย่าใส่ข้อมูลส่วนตัวในข้อความหรือในรูป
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
            <button type="button" class="mon-btn is-danger" disabled={busy || working} onClick={close}>
              {busy ? 'กำลังปิด…' : 'ปิดเรื่องและลบข้อความ'}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
