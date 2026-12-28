import type { Summary } from '@tangwong/meeting';
import { STANDUP_REVIEW_MAX, type StandupPreview } from '@tangwong/protocol';
import { createPortal } from 'preact/compat';
import { useEffect, useState } from 'preact/hooks';
import { ApiError, api } from '../lib/api';
import type { HouseSession } from '../lib/house';
import { toast } from '../lib/store';
import { ConfirmButton, Modal } from './common';
import '../styles/standup-review.css';

type Props = { house: HouseSession; close: () => void } & (
  | { sum: Summary; interval?: never }
  | { interval: { startedAt: number; endedAt: number }; sum?: never }
);

const localTime = (at: number) => new Date(at + 7 * 3600_000).toISOString().slice(0, 16);
const bangkok = (value: string) => Date.parse(`${value}:00+07:00`);

/** An explicit time window, frozen when the editor opens. Never infer a Daily or its recipients. */
export function MeetingReview({ house }: { house: HouseSession }) {
  const [from, setFrom] = useState(() => localTime(house.serverNow() - 30 * 60_000));
  const [until, setUntil] = useState('');
  const [interval, select] = useState<Props['interval']>();
  const [error, setError] = useState(false);
  const open = () => {
    const now = house.serverNow();
    const startedAt = bangkok(from);
    const endedAt = until ? bangkok(until) : now;
    if (
      !(
        startedAt > 0 &&
        endedAt <= now &&
        startedAt < endedAt &&
        endedAt - startedAt <= 4 * 3600_000 &&
        startedAt >= now - 90 * 86400_000
      )
    )
      return setError(true);
    setError(false);
    select({ startedAt, endedAt });
  };
  return (
    <>
      <div class="mt-range">
        <b>สรุปประชุมตามช่วงเวลา</b>
        <small>เลือกเวลาไทยย้อนหลัง 90 วัน ครั้งละไม่เกิน 4 ชั่วโมง</small>
        <label>
          เริ่ม
          <input type="datetime-local" value={from} onInput={(e) => setFrom(e.currentTarget.value)} />
        </label>
        <label>
          สิ้นสุด (เว้นว่างถึงตอนนี้)
          <input type="datetime-local" value={until} onInput={(e) => setUntil(e.currentTarget.value)} />
        </label>
        {error && <small role="alert">ตรวจเวลาเริ่มและสิ้นสุด ช่วงเวลาต้องอยู่ในอดีตและไม่เกิน 4 ชั่วโมง</small>}
        <button type="button" class="btn sm" disabled={house.status.value !== 'open'} onClick={open}>
          เปิดร่างสรุปประชุม
        </button>
      </div>
      {interval && <StandupReview house={house} interval={interval} close={() => select(undefined)} />}
    </>
  );
}

/** Only mounted on explicit request. The draft stays local to this editor. */
export function StandupReview(props: Props) {
  return createPortal(<ReviewDialog {...props} />, document.getElementById('app') ?? document.body);
}

function ReviewDialog({ house, sum, interval, close }: Props) {
  const [ai, setAi] = useState(false);
  const [waitingAI, setWaitingAI] = useState(false);
  const [draft, setDraft] = useState<StandupPreview | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<'loading' | 'sending' | null>(null);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [stale, setStale] = useState(false);
  const connected = house.status.value === 'open';
  const round = { room: house.meetAt.value, sid: house.sid.value };
  const canSend = !!sum || draft?.canSend === true;
  const body = text.trim();
  const tooLong = body.length > STANDUP_REVIEW_MAX;

  async function load(askAI: boolean) {
    if (!connected || busy) return;
    setWaitingAI(askAI);
    setBusy('loading');
    setError('');
    try {
      const source = { ...round, ...(askAI ? { ai: true } : {}) };
      const data = await api.previewStandup(
        house.id,
        sum
          ? { ...source, action: 'preview', id: sum.id, startedAt: sum.startedAt }
          : { ...source, action: 'meeting-preview', ...interval },
      );
      setAi(askAI && !!data.ai);
      setDraft(data);
      setText(data.text);
      setStale(false);
    } catch {
      setError(sum ? 'โหลดร่างไม่ได้ เช็กว่ายังอยู่ในห้องและยังไม่ได้ส่งสรุปรอบนี้' : 'โหลดร่างไม่ได้ ลองเช็กช่วงเวลาและการเชื่อมต่อห้องประชุม');
    } finally {
      setBusy(null);
    }
  }

  useEffect(() => {
    void load(false);
  }, []);

  async function copy() {
    if (!draft) return;
    try {
      await navigator.clipboard.writeText([draft.header, body].join('\n'));
      toast('คัดลอกสรุปแล้ว');
    } catch {
      toast('คัดลอกไม่ได้');
    }
  }

  async function send() {
    if (!canSend || !draft || !confirm || !connected || busy || !body || tooLong || stale) return;
    setBusy('sending');
    setError('');
    try {
      const source = { ...round, ...(ai ? { ai: true } : {}), revision: draft.revision, text: body };
      const result = await api.sendStandup(
        house.id,
        sum
          ? { ...source, action: 'send', id: sum.id, startedAt: sum.startedAt }
          : { ...source, action: 'meeting-send', ...interval },
      );
      if (interval) {
        if (!result.sent) throw new Error('unconfirmed');
        toast('ส่งสรุปประชุมไป Slack แล้ว');
      }
      // The HTTP acknowledgement only claims the round. The meeting card shows the actual Slack receipt.
      close();
    } catch (e) {
      setConfirm(false);
      setStale(true);
      setError(
        e instanceof ApiError && e.code === 'standup_changed'
          ? 'ข้อมูลรอบนี้เปลี่ยนแล้ว คัดลอกส่วนที่แก้ก่อนโหลดร่างใหม่'
          : sum
            ? 'ยืนยันการส่งไม่ได้ เช็กการ์ดสรุปและ Slack ก่อนลองใหม่'
            : 'ยืนยันการส่งไม่ได้ ตรวจใน Slack ก่อนส่งซ้ำ',
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <Modal
      open
      icon="pen"
      title={sum ? 'ตรวจสรุปก่อนส่ง Slack' : 'ตรวจสรุปประชุม'}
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
                  {draft.ai === 'ready'
                    ? `ร่างจาก AI · ตรวจผู้พูด สถานะงานและสิ่งที่ต้องทำกับบทถอดเสียง ${draft.clips} ช่วงจาก ${draft.speakers} คน`
                    : draft.ai === 'unavailable'
                      ? 'AI ไม่พร้อม ใช้ร่างจากข้อมูลในห้องแทน'
                      : draft.ai === 'empty'
                        ? 'AI ไม่พบข้อมูลพอที่จะสรุป ตรวจคำพูดและอัปเดตที่มีอยู่'
                        : draft.clips
                          ? `คัดตามคำสำคัญจากบทถอดเสียง ${draft.clips} ช่วง ผู้พูด ${draft.speakers} คน ตรวจชื่อและเนื้อหาก่อนส่ง`
                          : 'ยังไม่มีคำพูดที่คัดไว้ หากเพิ่งจบรอบ ระบบอาจยังถอดเสียงอยู่ ลองโหลดร่างใหม่'}
                  {draft.partial && ' · สรุปได้เพียงบางส่วน โปรดตรวจบทถอดเสียงเพิ่มเติม'}
                  {house.missingSpeech.value && ' · การถอดเสียงเคยสะดุด ตรวจส่วนที่อาจขาดก่อนส่ง'}
                </small>
                <div class="su-ai">
                  <small>
                    เมื่อเลือก AI ระบบจะส่งข้อความบางช่วงไปยังเครื่องประมวลผลของตั้งวง เพื่อช่วยแยกงานที่ทำแล้ว งานถัดไป
                    และเรื่องที่ต้องการความช่วยเหลือ
                  </small>
                  {text !== draft.text ? (
                    <ConfirmButton
                      class="btn sm"
                      label="ให้ AI ช่วยร่าง"
                      confirm="ใช้ AI แทนที่ร่างที่แก้ไข"
                      disabled={!connected || !!busy}
                      onConfirm={() => void load(true)}
                    />
                  ) : (
                    <button
                      type="button"
                      class="btn sm"
                      disabled={!connected || !!busy}
                      onClick={() => void load(true)}
                    >
                      ให้ AI ช่วยร่าง
                    </button>
                  )}
                </div>
                <label>
                  {canSend ? 'ข้อความที่จะส่งไป Slack' : 'ร่างสรุปส่วนตัว'}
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
                ? sum
                  ? 'ทุกคนในช่อง Slack จะเห็นข้อความนี้ รวมถึงคนนอกบ้าน ส่งสรุปรอบนี้ได้ครั้งเดียว'
                  : 'ทุกคนในช่อง Slack จะเห็นสรุปช่วงเวลาที่เลือก รวมถึงคนนอกบ้าน'
                : canSend
                  ? 'ลบส่วนที่ไม่อยากแชร์ได้ ปิดหน้าต่างแล้วร่างที่แก้จะหาย'
                  : 'คัดลอกไว้ก่อนปิด เฉพาะเจ้าของบ้านในห้องที่เชื่อม Slack ส่งสรุปได้ ถ้าช่วงเวลาทับกับ Daily ให้ผู้เริ่มส่งจากการ์ดรอบนั้น'}
            </small>
          </>
        )}
        {!connected && <small role="status">กำลังเชื่อมต่อห้องประชุม</small>}
        {busy && (
          <small role="status">
            {busy === 'loading' ? (waitingAI ? 'AI กำลังช่วยร่างสรุป…' : 'กำลังโหลดร่าง…') : 'กำลังส่งคำขอ…'}
          </small>
        )}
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
                  onConfirm={() => void load(false)}
                />
              ) : (
                <button type="button" class="btn" disabled={!connected || !!busy} onClick={() => void load(false)}>
                  โหลดร่างใหม่
                </button>
              )}
              {interval && (
                <button type="button" class="btn" disabled={!draft || !body || !!busy} onClick={copy}>
                  คัดลอกสรุป
                </button>
              )}
              {canSend && (
                <button
                  type="button"
                  class="btn primary"
                  disabled={!draft || !connected || !body || tooLong || !!busy || stale}
                  onClick={() => setConfirm(true)}
                >
                  ส่งไป Slack
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
