import { readReport, reportHtml, type Summary } from '@tangwong/meeting';
import { LINE_REPORT_MAX, STANDUP_REVIEW_MAX, type StandupPreview } from '@tangwong/protocol';
import { createPortal, memo } from 'preact/compat';
import { useEffect, useState } from 'preact/hooks';
import { ApiError, api } from '../lib/api';
import type { HouseSession } from '../lib/house';
import { toast } from '../lib/store';
import { ConfirmButton, Modal } from './common';
import '../styles/standup-review.css';

type Props = { line?: boolean; house: HouseSession; close: () => void } & (
  | { sum: Summary; interval?: never }
  | { interval: { startedAt: number; endedAt: number }; sum?: never }
);

const bangkokISO = (at: number) => new Date(at + 7 * 3600_000).toISOString();
const localTime = (at: number) => bangkokISO(at).slice(0, 16);
const bangkok = (value: string) => Date.parse(`${value}:00+07:00`);

/** An explicit time window, frozen when the editor opens. Never infer a Daily or its recipients. */
export function MeetingReview({ house }: { house: HouseSession }) {
  const [from, setFrom] = useState(() => localTime(house.serverNow() - 30 * 60_000));
  const [until, setUntil] = useState('');
  const [interval, select] = useState<Props['interval']>();
  const [error, setError] = useState(false);
  const [line, setLine] = useState(false);
  const linked = house.role.value === 'owner' && house.viewOf(house.meetAt.value)?.lineReview;
  useEffect(() => {
    if (line && !linked) select(undefined);
  }, [line, linked]);
  const open = (useLine: boolean) => {
    setLine(useLine);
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
        <small>เวลาไทย ย้อนหลัง 90 วัน ครั้งละไม่เกิน 4 ชั่วโมง</small>
        {!house.speechEnabled.value && <small>ระบบปิดการถอดเสียงอยู่ ยังสรุปงานที่เพิ่มในห้องช่วงนี้ได้</small>}
        <label>
          เริ่ม
          <input type="datetime-local" value={from} onInput={(e) => setFrom(e.currentTarget.value)} />
        </label>
        <label>
          สิ้นสุด (เว้นว่างถึงตอนนี้)
          <input type="datetime-local" value={until} onInput={(e) => setUntil(e.currentTarget.value)} />
        </label>
        {error && <small role="alert">ตรวจเวลาเริ่มและสิ้นสุดอีกครั้ง</small>}
        <button type="button" class="btn sm" disabled={house.status.value !== 'open'} onClick={() => open(false)}>
          เปิดร่างสรุปประชุม
        </button>
        {linked && (
          <button type="button" class="btn sm" disabled={house.status.value !== 'open'} onClick={() => open(true)}>
            ตรวจสรุปก่อนส่งกลุ่ม LINE
          </button>
        )}
      </div>
      {interval && (!line || linked) && (
        <StandupReview line={line} house={house} interval={interval} close={() => select(undefined)} />
      )}
    </>
  );
}

/** Only mounted on explicit request. The draft stays local to this editor. */
export function StandupReview(props: Props) {
  return createPortal(<ReviewDialog {...props} />, document.getElementById('app') ?? document.body);
}

/** Keep private source text out of the editable and confirmed message, including clipboard exports. */
const DraftEvidence = memo(function DraftEvidence({
  evidence,
  edited,
}: {
  evidence: NonNullable<StandupPreview['evidence']>;
  edited: boolean;
}) {
  return (
    <details class="su-evidence">
      <summary>
        ตรวจคำพูดต้นฉบับ · {evidence.length} ข้อ
        {edited && <small>แก้ไขข้อความแล้ว · อ้างอิงร่างเดิมจาก AI เท่านั้น</small>}
      </summary>
      <small>เวลาไทย · เฉพาะผู้ขอร่าง ไม่แนบเมื่อคัดลอกหรือส่งสรุป</small>
      <div class="su-sources">
        {evidence.map(({ name, label, text, sources, asked }, i) => (
          <details key={i}>
            <summary>
              <b>
                {name} · {label}
              </b>{' '}
              · {text}
            </summary>
            {asked?.map((q, j) => (
              <div key={`q${j}`}>
                <small>{q.name} พูดก่อนหน้า</small>
                <p>{q.text}</p>
              </div>
            ))}
            {sources.map(({ at, text: original, corrections }, j) => (
              <div key={j}>
                <time dateTime={new Date(at).toISOString()}>{bangkokISO(at).slice(11, 19)} น.</time>
                <p>{original}</p>
                {corrections?.length ? <small>คำที่ปรับก่อนสรุป · {corrections.join(' · ')}</small> : null}
              </div>
            ))}
          </details>
        ))}
      </div>
    </details>
  );
});

/** The message as the channel will see it. The Worker reads the same layout from the same text when it posts. */
function ReportView({ header, text }: { header: string; text: string }) {
  const { title, note, paragraphs } = readReport(header, text);
  return (
    <div class="su-view">
      <b class="su-view-title">{title}</b>
      {note && <small>{note}</small>}
      {paragraphs.map((parts, i) => (
        <section key={i}>
          {parts.map((part, j) =>
            part.kind === 'list' ? (
              <ul key={j}>
                {part.points.map((point, k) => (
                  <li key={k}>
                    {point.title && <b>{point.title}</b>} {point.text}
                    {point.details.length > 0 && (
                      <ul>
                        {point.details.map((detail, n) => (
                          <li key={n}>{detail}</li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p key={j} class={part.kind}>
                {part.kind === 'mark' && <span aria-hidden="true">{part.mark}</span>}
                {part.text}
              </p>
            ),
          )}
        </section>
      ))}
    </div>
  );
}

/** With its layout where the browser allows it, so that a paste into Slack keeps the names bold and the points in
 * lists. Other programs take the plain text. */
async function copyReport(header: string, text: string) {
  const plain = `${header}\n\n${text}`;
  try {
    const as = (type: string, value: string) => ({ [type]: new Blob([value], { type }) });
    await navigator.clipboard.write([
      new ClipboardItem({ ...as('text/plain', plain), ...as('text/html', reportHtml(header, text)) }),
    ]);
  } catch {
    await navigator.clipboard.writeText(plain);
  }
}

function ReviewDialog({ house, sum, interval, close, line }: Props) {
  const provider = line ? 'LINE' : 'Slack';
  const [ai, setAi] = useState(false);
  const [draft, setDraft] = useState<StandupPreview | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<'loading' | 'ai' | 'sending' | null>(null);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [stale, setStale] = useState(false);
  const connected = house.status.value === 'open';
  const round = { room: house.meetAt.value, sid: house.sid.value, ...(line && { provider: 'line' as const }) };
  const canSend = !!sum || draft?.canSend === true;
  const body = text.trim();
  const coverage = draft?.coverage;
  const missing = coverage ? coverage.eligible - coverage.processed : 0;
  const maxLength = line ? LINE_REPORT_MAX - (draft?.header.length ?? 0) - 2 : STANDUP_REVIEW_MAX;
  const tooLong = body.length > maxLength;

  async function load(askAI: boolean) {
    if (!connected || busy) return;
    setBusy(askAI ? 'ai' : 'loading');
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
      setError(sum ? 'โหลดร่างไม่ได้ ตรวจห้องและสถานะการส่ง' : 'โหลดร่างไม่ได้ ตรวจห้องและช่วงเวลา');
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
      await copyReport(draft.header, body);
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
        toast(`ส่งสรุปประชุมไป ${provider} แล้ว`);
      }
      // The HTTP acknowledgement only claims the round. The meeting card shows the actual provider receipt.
      close();
    } catch (e) {
      setConfirm(false);
      setStale(true);
      setError(
        e instanceof ApiError && e.code === 'standup_changed'
          ? 'ข้อมูลรอบนี้เปลี่ยนแล้ว คัดลอกส่วนที่แก้ก่อนโหลดร่างใหม่'
          : `ยืนยันการส่งไม่ได้ ตรวจใน ${provider} ก่อนส่งซ้ำ`,
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <Modal
      open
      icon="pen"
      title={sum || line ? `ตรวจสรุปก่อนส่ง ${provider}` : 'ตรวจสรุปประชุม'}
      size="md"
      onClose={() => {
        if (busy !== 'sending') close();
      }}
    >
      <div class="su-review">
        {draft && (
          <>
            {confirm ? (
              line ? (
                <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{`${draft.header}\n\n${body}`}</pre>
              ) : (
                <ReportView header={draft.header} text={body} />
              )
            ) : (
              <>
                <b>{draft.header}</b>
                <small role="status">
                  {draft.ai === 'ready'
                    ? `ร่างจาก AI · อ้างอิง ${draft.clips} ช่วงจาก ${draft.speakers} คน ตรวจผู้พูดและสถานะก่อนส่ง`
                    : draft.ai === 'unavailable'
                      ? 'AI ไม่พร้อม แสดงเฉพาะงานและอัปเดตที่บันทึกไว้'
                      : draft.ai === 'empty'
                        ? 'ยังสรุปจากเสียงไม่ได้ แสดงเฉพาะงานและอัปเดตที่บันทึกไว้'
                        : draft.clips
                          ? `คัดตามคำสำคัญ ${draft.clips} ช่วงจาก ${draft.speakers} คน ตรวจผู้พูดและสถานะก่อนส่ง`
                          : house.speechEnabled.value
                            ? 'ยังไม่มีคำพูด ลองโหลดร่างใหม่หลังถอดเสียง'
                            : 'ไม่มีบทถอดเสียง แสดงเฉพาะงานและอัปเดตที่บันทึกไว้'}
                  {coverage && (
                    <>
                      <br />
                      โหลดบทถอดเสียงได้ {coverage.total} ช่วง · AI ประมวลผลได้ {coverage.processed} จาก {coverage.eligible}{' '}
                      ช่วงที่มีเนื้อหา
                    </>
                  )}
                  {missing > 0
                    ? ` · ยังขาด ${missing} ช่วง ตรวจบทถอดเสียงก่อนส่ง`
                    : draft.partial && ' · สรุปได้เพียงบางส่วน ตรวจบทถอดเสียงก่อนส่ง'}
                  {house.missingSpeech.value && ' · เสียงอาจขาดช่วง ตรวจบทถอดเสียงก่อนส่ง'}
                </small>
                {draft.unresolvedSpeakers?.length && draft.ai !== 'unavailable' ? (
                  <small>ยังสรุปคำพูดของ {draft.unresolvedSpeakers.join(' · ')} ไม่ได้ ตรวจบทถอดเสียงก่อนส่ง</small>
                ) : null}
                {house.speechEnabled.value && (
                  <div class="su-ai">
                    <small>เมื่อเลือก AI เครื่องประมวลผลของตั้งวงจะรับบทถอดเสียงทุกช่วงที่มีเนื้อหาเพื่อสรุปแยกคน และอาจปรับคำเฉพาะ</small>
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
                )}
                <label>
                  {canSend ? `ข้อความที่จะส่งไป ${provider}` : 'ร่างสรุปส่วนตัว'}
                  <textarea
                    value={text}
                    rows={10}
                    disabled={!!busy}
                    onInput={(e) => setText(e.currentTarget.value)}
                    placeholder="พิมพ์สรุปหรือโหลดร่างใหม่"
                  />
                </label>
                {draft.ai === 'ready' && draft.evidence?.length && !busy ? (
                  <DraftEvidence evidence={draft.evidence} edited={text !== draft.text} />
                ) : null}
                {tooLong && <small role="alert">ย่อข้อความให้เหลือไม่เกิน {maxLength.toLocaleString('en')} ตัวอักษร</small>}
              </>
            )}
            <small>
              {confirm
                ? line
                  ? `ทุกคนในกลุ่ม LINE ที่ผูกกับบ้าน ${house.house.value?.name ?? ''} รวมถึงคนนอกบ้านจะเห็นข้อความนี้ ส่งได้ครั้งเดียว`
                  : `ทุกคนในช่อง Slack รวมถึงคนนอกบ้านจะเห็นข้อความนี้${sum ? ' ส่งได้ครั้งเดียว' : ''}`
                : canSend
                  ? 'ปิดหน้าต่างแล้วร่างที่แก้จะหาย'
                  : line
                    ? 'ช่วงนี้ไม่มีข้อมูลใหม่ให้ส่ง หรือมี Daily อยู่ในช่วงที่เลือก ให้ผู้เริ่มส่งจากการ์ด Daily'
                    : 'คัดลอกไว้ก่อนปิด เฉพาะเจ้าของบ้านส่งได้ในห้องที่เชื่อม Slack ส่วน Daily ผู้เริ่มส่งจากการ์ดรอบนั้น'}
            </small>
          </>
        )}
        {!connected && <small role="status">กำลังเชื่อมต่อห้องประชุม</small>}
        {busy && (
          <small role="status">
            {busy === 'ai' ? 'AI กำลังช่วยร่าง…' : busy === 'loading' ? 'กำลังโหลดร่าง…' : 'กำลังส่ง…'}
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
                ยืนยันส่งไป {provider}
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
                  ส่งไป {provider}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
