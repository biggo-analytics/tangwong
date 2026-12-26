import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { LocalMedia } from '../lib/media';
import { borrowModel, dictate } from '../lib/speech-session';
import { Icon } from './common';

const fields = ['ทำไปแล้ว', 'วันนี้', 'ติดอะไรไหม'];

interface Props {
  media?: LocalMedia;
  privateMic?: boolean;
  turn?: string | null;
  onInsert: (text: string, field: number) => boolean;
  insertLabel?: string;
}

/** Local scratchpad. It can only insert text into the existing, unsent form. */
export function VoiceDraft({ media, privateMic, turn, onInsert, insertLabel }: Props) {
  const standup = turn !== undefined;
  const model = useRef<Awaited<ReturnType<typeof borrowModel>> | null>(null);
  const session = useRef<ReturnType<typeof dictate> | null>(null);
  const mounted = useRef(true);
  const [phase, setPhase] = useState<'off' | 'loading' | 'ready' | 'live' | 'ending'>('off');
  const [progress, setProgress] = useState(0);
  const [note, setNote] = useState('');
  const [draft, setDraft] = useState('');
  const [field, setField] = useState(0);
  const editor = useRef<HTMLTextAreaElement>(null);
  const mic = privateMic ? 'private' : media?.mic.value ? media.micInput.value : null;
  const busy = phase === 'live' || phase === 'ending';

  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      session.current?.discard();
      session.current = null;
      model.current?.release();
    };
  }, []);

  useLayoutEffect(() => {
    const area = editor.current;
    if (busy && draft && area) area.scrollTop = area.scrollHeight;
  }, [busy, draft]);

  function stop() {
    if (!session.current) return;
    setPhase('ending');
    session.current.stop();
  }

  // A turn may be advanced by somebody else. Keep the draft, never resume on a subsequent turn.
  useLayoutEffect(() => {
    return stop;
  }, [turn, mic]);

  async function prepare() {
    setNote('');
    setProgress(0);
    setPhase('loading');
    try {
      const ready = await borrowModel((mb) => mounted.current && setProgress(mb));
      if (!mounted.current) return ready.release();
      model.current = ready;
      setPhase('ready');
    } catch {
      if (!mounted.current) return;
      setNote('โหลดตัวถอดเสียงไม่ได้ ลองใหม่หรือพิมพ์เอง');
      setPhase('off');
    }
  }

  function start() {
    if (
      !model.current ||
      !mic ||
      (mic !== 'private' && mic.track.readyState !== 'live') ||
      turn === null ||
      session.current
    )
      return;
    const before = draft.trimEnd();
    let heard = '';
    setNote('');
    setPhase('live');
    const finish = (failed: boolean) => {
      session.current = null;
      setPhase('ready');
      if (failed) setNote('ถอดเสียงสะดุด ตรวจร่างแล้วลองใหม่');
      else if (!heard) setNote('ไม่ได้ยินเสียงพูด ลองพูดใกล้ไมค์');
    };
    try {
      session.current = dictate(
        model.current.model,
        mic,
        (text) => {
          if (heard === text) return;
          heard = text;
          setDraft([before, text].filter(Boolean).join('\n'));
        },
        finish,
      );
      if (!session.current) {
        setPhase('ready');
        setNote('หยุดถอดเสียงในแผงอื่นก่อน');
      }
    } catch {
      finish(true);
    }
  }

  function insert() {
    const area = editor.current!;
    const { selectionStart: from, selectionEnd: to } = area;
    const text = (from === to ? draft : draft.slice(from, to)).trim();
    if (!text) return;
    if (!onInsert(text, field))
      return setNote(
        standup ? 'ข้อความรวมเกิน 300 ตัวอักษร ย่อร่างหรือเลือกเฉพาะส่วนที่จะเพิ่ม' : 'ข้อความยาวเกินไป เลือกเฉพาะส่วนที่จะเพิ่ม',
      );
    setDraft(from === to ? '' : (draft.slice(0, from) + draft.slice(to)).trim());
    setNote('เพิ่มในแบบฟอร์มแล้ว ตรวจร่างก่อนส่ง');
  }

  return (
    <section class="su-speech" aria-label="ถอดเสียงของฉัน">
      <div class="su-acts">
        {phase === 'off' ? (
          <button type="button" class="btn sm" onClick={prepare}>
            <Icon name="mic" />
            เตรียมถอดเสียง
          </button>
        ) : phase === 'loading' ? (
          <span role="status">กำลังเตรียมถอดเสียง {progress > 0 && `· ${progress} MB`}</span>
        ) : busy ? (
          <button type="button" class="btn sm primary" disabled={phase === 'ending'} onClick={stop}>
            {phase === 'live' ? 'หยุดถอดเสียง' : 'กำลังถอดเสียงช่วงท้าย…'}
          </button>
        ) : (
          <button type="button" class="btn sm" disabled={turn === null || !mic} onClick={start}>
            <Icon name="mic" />
            เริ่มถอดเสียง
          </button>
        )}
        <small>
          {busy
            ? 'กำลังถอดเสียงจากไมค์ของคุณ'
            : phase === 'off'
              ? 'โหลดครั้งแรก 57 MB'
              : turn === null
                ? 'เริ่มได้เมื่อถึงคิวคุณ'
                : !mic
                  ? media?.mic.value
                    ? 'รับเสียงจากไมค์ไม่ได้'
                    : 'เปิดไมค์ประชุมก่อน'
                  : media?.pushToTalk.value
                    ? 'กดค้างเพื่อพูดตามปกติ'
                    : 'พร้อมถอดเสียง'}
        </small>
      </div>
      {(busy || draft) && (
        <>
          <label>
            ร่างส่วนตัว · {busy ? 'เฉพาะคุณที่เห็น' : 'เลือกข้อความที่จะเพิ่ม · ปิดแผงแล้วร่างจะหาย'}
            <textarea
              ref={editor}
              rows={4}
              value={draft}
              readOnly={busy}
              onInput={(e) => setDraft(e.currentTarget.value)}
            />
          </label>
          {!busy && (
            <div class="su-acts">
              {standup && (
                <select
                  aria-label="เพิ่มร่างในช่อง"
                  value={field}
                  onChange={(e) => setField(Number(e.currentTarget.value))}
                >
                  {fields.map((label, i) => (
                    <option key={label} value={i}>
                      {label}
                    </option>
                  ))}
                </select>
              )}
              <button type="button" class="btn sm" onClick={insert}>
                {insertLabel ?? (standup ? 'เพิ่มในอัปเดต' : 'เพิ่มข้อความ')}
              </button>
              <button
                type="button"
                class="btn xs ghost"
                onClick={() => {
                  setDraft('');
                  setNote('');
                }}
              >
                ล้างร่าง
              </button>
            </div>
          )}
        </>
      )}
      {note && <span role="status">{note}</span>}
      <small>
        ถอดเสียงในเครื่อง ไม่ส่งเสียงให้ Paxa Labs
        {standup ? ' · บันทึกแล้วทั้งบ้านเห็นข้อความ' : privateMic ? ' · ไมค์ส่วนตัว' : ' · ผู้ร่วมประชุมยังได้ยินตามปกติ'}
        <br />
        <a href="https://paxalabs.com/models/paxa-poopeyasr" target="_blank" rel="noopener noreferrer">
          Paxa PoopeyASR by Paxa Labs
        </a>{' '}
        · CC BY-SA 4.0
      </small>
    </section>
  );
}
