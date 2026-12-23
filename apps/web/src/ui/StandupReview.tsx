import type { Summary } from '@tangwong/meeting';
import { STANDUP_REVIEW_MAX, type StandupPreview } from '@tangwong/protocol';
import { createPortal } from 'preact/compat';
import { useEffect, useState } from 'preact/hooks';
import { ApiError, api } from '../lib/api';
import type { HouseSession } from '../lib/house';
import { ConfirmButton, Modal } from './common';
import '../styles/standup-review.css';

type Props = { house: HouseSession; sum: Summary };

/** Only mounted for the starter on explicit request. The draft stays local to this editor. */
export function StandupReview({ house, sum, close }: Props & { close: () => void }) {
  return createPortal(
    <ReviewDialog house={house} sum={sum} close={close} />,
    document.getElementById('app') ?? document.body,
  );
}

function ReviewDialog({ house, sum, close }: Props & { close: () => void }) {
  const [draft, setDraft] = useState<StandupPreview | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<'loading' | 'sending' | null>(null);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [stale, setStale] = useState(false);
  const connected = house.status.value === 'open';
  const round = { room: house.meetAt.value, sid: house.sid.value, id: sum.id, startedAt: sum.startedAt };
  const body = text.trim();
  const tooLong = body.length > STANDUP_REVIEW_MAX;

  async function load() {
    if (!connected || busy) return;
    setBusy('loading');
    setError('');
    try {
      const data = await api.previewStandup(house.id, { ...round, action: 'preview' });
      setDraft(data);
      setText(data.text);
      setStale(false);
    } catch {
      setError('โหลดร่างไม่ได้ ตรวจว่าคุณยังอยู่ในห้องและรอบนี้ยังไม่ได้ส่ง');
    } finally {
      setBusy(null);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function send() {
    if (!draft || !confirm || !connected || busy || !body || tooLong || stale) return;
    setBusy('sending');
    setError('');
    try {
      await api.sendStandup(house.id, { ...round, action: 'send', revision: draft.revision, text: body });
      // The HTTP acknowledgement only claims the round. The meeting card shows the actual Slack receipt.
      close();
    } catch (e) {
      setConfirm(false);
      setStale(true);
      setError(
        e instanceof ApiError && e.code === 'standup_changed'
          ? 'ข้อมูลรอบนี้เปลี่ยนแล้ว คัดลอกส่วนที่แก้ไว้ก่อนโหลดร่างใหม่'
          : 'ยืนยันการส่งไม่ได้ ตรวจสถานะบนการ์ดและใน Slack ก่อนลองอีกครั้ง',
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <Modal
      open
      icon="pen"
      title="ตรวจสรุปก่อนส่ง Slack"
      size="md"
      onClose={() => {
        if (busy !== 'sending') close();
      }}
    >
      <div class="su-review">
        {draft && (
          <>
            <b>{draft.header}</b>
            {confirm ? (
              <pre>{body}</pre>
            ) : (
              <>
                <small>
                  {draft.clips
                    ? `คัดจากบทถอดเสียง ${draft.clips} ช่วงของผู้พูด ${draft.speakers} คนตามคำสำคัญ ตรวจชื่อและเนื้อหาก่อนส่ง`
                    : 'ยังไม่มีช่วงคำพูดที่คัดได้ หากเพิ่งจบรอบ คลิปเสียงอาจยังถอดไม่เสร็จ ลองโหลดร่างใหม่'}
                  {draft.partial && ' · ข้อมูลไม่ครบ ใช้คำพูด 3,000 ช่วงแรกเท่านั้น'}
                </small>
                <label>
                  ข้อความที่จะส่งไป Slack
                  <textarea
                    value={text}
                    rows={10}
                    disabled={!!busy}
                    onInput={(e) => setText(e.currentTarget.value)}
                    placeholder="ยังไม่มีเนื้อหา พิมพ์สรุปเองหรือโหลดร่างใหม่"
                  />
                </label>
                {tooLong && (
                  <small role="alert">ย่อข้อความให้เหลือไม่เกิน {STANDUP_REVIEW_MAX.toLocaleString('en')} ตัวอักษร</small>
                )}
              </>
            )}
            <small>
              {confirm
                ? 'ทุกคนในช่อง Slack ของทีมจะเห็นข้อความนี้ รวมถึงคนที่ไม่ได้อยู่ในบ้าน เมื่อส่งแล้วจะส่งรอบนี้ซ้ำไม่ได้'
                : 'ลบข้อมูลที่ไม่ต้องการแชร์ได้ ร่างที่แก้จะหายเมื่อปิดหน้าต่างนี้'}
            </small>
          </>
        )}
        {!connected && <small role="status">กำลังรอเชื่อมต่อห้องประชุม</small>}
        {busy && <small role="status">{busy === 'loading' ? 'กำลังโหลดร่าง…' : 'กำลังขอส่งสรุป…'}</small>}
        {error && <small role="alert">{error}</small>}
        <div class="su-acts">
          {confirm ? (
            <>
              <button type="button" class="btn" disabled={!!busy} onClick={() => setConfirm(false)}>
                กลับไปแก้ไข
              </button>
              <button type="button" class="btn primary" disabled={!connected || !!busy} onClick={send}>
                ยืนยันส่งไป Slack
              </button>
            </>
          ) : (
            <>
              <button type="button" class="btn ghost" disabled={!!busy} onClick={close}>
                ปิดโดยไม่ส่ง
              </button>
              {draft && text !== draft.text ? (
                <ConfirmButton
                  class="btn"
                  label="โหลดร่างใหม่"
                  confirm="แทนที่ร่างที่แก้ไข"
                  disabled={!connected || !!busy}
                  onConfirm={load}
                />
              ) : (
                <button type="button" class="btn" disabled={!connected || !!busy} onClick={load}>
                  โหลดร่างใหม่
                </button>
              )}
              <button
                type="button"
                class="btn primary"
                disabled={!draft || !connected || !body || tooLong || !!busy || stale}
                onClick={() => setConfirm(true)}
              >
                ส่งไป Slack
              </button>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
