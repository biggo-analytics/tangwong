import '../styles/meeting-tools.css';
import { CHAT_TEXT_MAX, type MeetChat, type Summary } from '@tangwong/meeting';
import { memo } from 'preact/compat';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { downloadText } from '../lib/download-text';
import type { HouseSession } from '../lib/house';
import type { LocalMedia } from '../lib/media';
import { diagram, MAX_STEPS, recap, shareSteps, steps } from '../lib/meeting-tools';
import { toast } from '../lib/store';
import { clock, day } from '../lib/util';
import { useVisibleTick } from '../lib/visible-tick';
import { MeetingReview } from './StandupReview';
import { VoiceDraft } from './VoiceDraft';

type Props = { house: HouseSession; media: LocalMedia; onPick?: (line: MeetChat) => void };

export function transcriptText(lines: MeetChat[]) {
  return lines.map((m) => `${day(m.at)} ${clock(m.at)} · ${m.name}: ${m.text}`).join('\n');
}

export async function copyText(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    toast('คัดลอกไม่ได้ เบราว์เซอร์ไม่อนุญาต');
  }
}

const row = (m: MeetChat, speech: boolean, onPick?: Props['onPick']) => (
  <p key={`${speech}:${m.id}`}>
    <small>
      {speech ? 'เสียง' : 'แชท'} · {m.name} · {day(m.at)} {clock(m.at)} · #{m.id}
    </small>
    <br />
    {m.text}{' '}
    {speech && onPick && (
      <button type="button" class="btn xs" onClick={() => onPick(m)}>
        ใช้เป็นร่าง
      </button>
    )}
  </p>
);

const precise = new Intl.DateTimeFormat('th-TH', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  timeZone: 'Asia/Bangkok',
});
function TranscriptDownload({ house, sum }: { house: HouseSession; sum?: Summary }) {
  const session = useRef<AbortController | undefined>(undefined);
  const [count, update] = useState<number>();
  const [note, setNote] = useState('');
  const room = house.meetAt.value;
  const sid = house.sid.value;
  const connected = house.status.value === 'open';
  useLayoutEffect(
    () => () => {
      session.current?.abort();
      session.current = undefined;
      update(undefined);
    },
    [room, sid, connected],
  );
  async function download() {
    if (session.current || !connected) return;
    const current = new AbortController();
    session.current = current;
    const until = sum?.endedAt ?? house.serverNow() + 1;
    setNote('');
    update(0);
    try {
      const lines = await house.downloadTranscript(sum?.startedAt ?? 0, until, current.signal, update);
      if (current.signal.aborted) return;
      if (!lines.length) return setNote('ไม่พบคำพูดที่บันทึกไว้ในช่วงนี้');
      const content = [
        `บทถอดเสียงอัตโนมัติ · ${sum ? `Daily รอบ ${sum.id}` : 'ห้องประชุม'} · เวลาไทย · ${lines.length} ช่วง`,
        'อาจมีช่วงตกหล่นหรือถอดผิด ตรวจสอบก่อนนำไปใช้หรือส่งต่อ',
        '',
        ...lines.map((m) => `${precise.format(m.at)} · #${m.id} · ${m.name} · ${m.text}`),
      ].join('\n');
      downloadText(`tangwong-${room}-${until}.txt`, 'text/plain;charset=utf-8', `\uFEFF${content}`);
      setNote(`เตรียมไฟล์แล้ว ${lines.length} ช่วง · ไฟล์ที่โหลดจะอยู่ในเครื่องจนกว่าคุณจะลบ`);
    } catch {
      if (!current.signal.aborted) setNote('โหลดไม่ครบ จึงยังไม่สร้างไฟล์ กรุณาลองใหม่');
    } finally {
      if (session.current === current) {
        session.current = undefined;
        update(undefined);
      }
    }
  }
  return (
    <>
      {count === undefined ? (
        <button type="button" class="btn sm" disabled={!connected} onClick={download}>
          {sum ? 'ดาวน์โหลดทั้งรอบ (.txt)' : 'ดาวน์โหลดทุกช่วงที่เก็บไว้ (.txt)'}
        </button>
      ) : (
        <button type="button" class="btn sm" onClick={() => session.current?.abort()}>
          ยกเลิกดาวน์โหลด · {count} ช่วง
        </button>
      )}
      {note && <small role="status">{note}</small>}
    </>
  );
}

/** Restrict the Daily view to loaded clips by capture time. Keep speech out of the house-wide summary. */
export function Transcript({ house, sum, onPick }: Pick<Props, 'house' | 'onPick'> & { sum?: Summary }) {
  const [open, setOpen] = useState(false);
  const all = house.transcript.value;
  const lines = sum && open ? all.filter((m) => m.at >= sum.startedAt && m.at < sum.endedAt) : all;
  return (
    <details class="su-transcript" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        {sum ? 'บทถอดเสียงรอบนี้' : 'บทถอดเสียงตามเวลา'}
        {(!sum || open) && ` · โหลดแล้ว ${lines.length}`}
      </summary>
      {open && (
        <>
          <small>เวลาไทย · เก็บคำพูดที่ถอดได้ 90 วัน เสียงเบา ไมค์ปิด หรือการเชื่อมต่อขัดข้องอาจทำให้ข้อมูลไม่ครบ</small>
          {house.missingSpeech.value && <p role="status">ไมค์ของคุณเคยถอดเสียงสะดุดในห้องนี้ โปรดตรวจช่วงที่อาจตกหล่น</p>}
          {!lines.length && <p>ยังไม่พบบทถอดเสียงในช่วงเวลานี้จากข้อมูลที่โหลดแล้ว</p>}
          <div class="su-acts">
            {house.moreTranscript.value && (
              <button type="button" class="btn sm" onClick={() => house.loadTranscript()}>
                ดูคำพูดก่อนหน้า
              </button>
            )}
            <button
              type="button"
              class="btn sm"
              disabled={!lines.length}
              onClick={() => void copyText(transcriptText(lines), 'คัดลอกบทถอดเสียงแล้ว ตรวจสอบก่อนแชร์ต่อ')}
            >
              คัดลอกส่วนที่โหลดแล้ว
            </button>
            <TranscriptDownload house={house} sum={sum} />
          </div>
          <div class="mt-transcript">{lines.map((m) => row(m, true, onPick))}</div>
        </>
      )}
    </details>
  );
}

function Flow({ lines }: { lines: string[] }) {
  // Thai combining marks take no extra horizontal space. Scroll the flow instead of shrinking labels.
  let x = 0;
  const nodes = lines.map((line, i) => {
    const width = Math.max(74, line.replace(/\p{M}/gu, '').length * 13 + 20);
    const left = x;
    x += width + 24;
    return (
      <g transform={`translate(${left} 0)`}>
        {i > 0 && <path d="M-21 20h17m-6 -6 6 6-6 6" fill="none" stroke="var(--accent)" stroke-width="2" />}
        <rect width={width} height="40" rx="9" fill="var(--accent-soft)" />
        <text x={width / 2} y="25" text-anchor="middle" fill="var(--ink)" font-size="13">
          {line}
        </text>
      </g>
    );
  });
  return (
    <div class="mt-flow">
      <svg width={x - 24} height="40" role="img" aria-label={lines.join(' → ')}>
        {nodes}
      </svg>
    </div>
  );
}

/** This is a view of the latest diagram in loaded room chat. The drawing canvas stays independent. */
export const BoardDiagram = memo(function BoardDiagram({ house }: { house: HouseSession }) {
  const msgs = house.meetChat.value;
  for (let i = msgs.length - 1; i >= 0; i--) {
    const msg = msgs[i]!;
    const lines = diagram(msg.text);
    if (lines) {
      return (
        <details class="mt-diagram" open>
          <summary>
            แผนผังจากแชท · {msg.name} · {day(msg.at)} {clock(msg.at)}
          </summary>
          <Flow lines={lines} />
        </details>
      );
    }
  }
  return null;
});

function CatchUp({ house, onPick }: Pick<Props, 'house' | 'onPick'>) {
  const [mins, setMins] = useState(15);
  useVisibleTick(30000);
  const lines = house.transcript.value;
  const recent = lines.slice(-40);
  const messages = [...house.meetChat.value.slice(-40), ...recent].sort((a, b) => a.at - b.at);
  const groups = recap(messages, house.serverNow() - mins * 60000);
  const room = house.viewOf(house.meetAt.value);
  const open = [...(room?.agenda ?? []), ...(room?.todo ?? [])].filter((item) => !item.done);
  return (
    <>
      {house.speechEnabled.value && (
        <>
          <label>
            ถอดเสียงไมค์ของฉัน
            <select
              value={house.speechMode.value}
              onChange={(e) => house.setSpeechMode(e.currentTarget.value === 'local' ? 'local' : 'cloud')}
            >
              <option value="cloud">คลาวด์ของตั้งวง (ค่าเริ่มต้น)</option>
              <option value="local">Paxa บนเครื่องนี้</option>
            </select>
          </label>
          <small>
            {house.speechMode.value === 'local'
              ? 'เครื่องนี้ถอดเสียงแล้วส่งข้อความ'
              : 'ส่งเสียงจากไมค์ไปถอดบนคลาวด์ของตั้งวง อาจใช้ GPU หรือ Paxa บน Cloudflare'}{' '}
            คนในห้องอ่านย้อนหลังได้ 90 วัน ไม่เก็บไฟล์เสียง ตรวจข้อความก่อนแชร์
          </small>
          <button
            type="button"
            class="btn sm"
            aria-pressed={house.liveCaptions.value}
            onClick={() => {
              house.liveCaptions.value = !house.liveCaptions.value;
            }}
          >
            {house.liveCaptions.value ? 'ปิดคำบรรยายสด' : 'เปิดคำบรรยายสด'}
          </button>
          <small>
            แสดงคำพูดในห้องเมื่อถอดเสร็จ ร่างคำพูดสดของคุณใช้{' '}
            <a href="https://paxalabs.com/models/paxa-poopeyasr" target="_blank" rel="noopener noreferrer">
              Paxa PoopeyASR by Paxa Labs
            </a>{' '}
            · CC BY-SA 4.0 บนเครื่อง โหลดครั้งแรก 57 MB
          </small>
        </>
      )}
      {house.speechEnabled.value && <Transcript house={house} onPick={onPick} />}
      {house.speechEnabled.value && <MeetingReview house={house} />}
      <label>
        ย้อนดูแชทห้องนี้{lines.length > 0 && 'และบทถอดเสียง'}
        <select value={mins} onChange={(e) => setMins(Number(e.currentTarget.value))}>
          <option value="15">15 นาที</option>
          <option value="30">30 นาที</option>
        </select>
      </label>
      <small>จัดกลุ่มตามคำสำคัญจาก 40 ข้อความล่าสุดที่โหลดไว้</small>
      {!groups.length && <p>ยังไม่มีข้อความในช่วงนี้</p>}
      {groups.map(([label, messages]) => (
        <details open={label !== 'บทสนทนา'}>
          <summary>
            {label} · {messages.length}
          </summary>
          {messages.map((m) => row(m, recent.includes(m), onPick))}
        </details>
      ))}
      {open.length > 0 && (
        <details open>
          <summary>วาระและงานที่ยังไม่เสร็จ · {open.length}</summary>
          {open.map((item) => (
            <p key={item.id}>
              {item.who && `${item.who} · `}
              {item.text}
            </p>
          ))}
        </details>
      )}
    </>
  );
}

const tools = ['ตามให้ทัน', 'แผนผัง', 'คู่มือ'] as const;

export const MeetingTools = memo(function MeetingTools(props: Props) {
  return <RoomTools key={props.house.meetAt.value} {...props} />;
});

function RoomTools({ house, media, onPick }: Props) {
  const [open, toggle] = useState(false);
  const [mode, choose] = useState(0);
  const [draft, set] = useState(['', '', '']);
  const [sent, remember] = useState<{ message: string; after: number }>();
  const zone = house.meetAt.value;
  const guide = mode === 2;
  const text = draft[mode]!;
  const write = (value: string) => set((prev) => prev.map((s, i) => (i === mode ? value : s)));
  const lines = steps(text);
  const message = shareSteps(lines, guide);
  const marking = guide && /\[\d\d:\d\d\]$/.test(text.trimEnd());
  const ready = lines.length >= (guide ? 1 : 2) && !marking;
  const fits = message.length <= CHAT_TEXT_MAX && lines.length <= MAX_STEPS;
  const shared =
    sent?.message === message &&
    house.meetChat.value.some((m) => m.id > sent.after && m.uid === house.uid && m.text === message);
  const add = (part: string) => {
    const prefix = text.trimEnd();
    write(prefix + (prefix ? (marking ? ' ' : '\n') : '') + part);
    return true;
  };
  const copy = () => copyText(guide ? lines.map((s, i) => `${i + 1}. ${s}`).join('\n') : lines.join(' → '), 'คัดลอกแล้ว');
  const send = () => {
    if (!ready || !fits || !house.open || house.meetAt.peek() !== zone) return;
    remember({ message, after: house.meetChat.peek().at(-1)?.id ?? 0 });
    house.send({ t: 'mt.chat', room: zone, text: message });
  };
  return (
    <>
      <button type="button" class="btn sm" aria-expanded={open} onClick={() => toggle(!open)}>
        เครื่องมือประชุม
      </button>
      {open && (
        <section class="su-speech mt-tools" aria-label="เครื่องมือประชุม">
          <div class="su-acts">
            {tools.map((label, i) => (
              <button
                type="button"
                class={`btn sm ${mode === i ? 'primary' : ''}`}
                aria-pressed={mode === i}
                onClick={() => choose(i)}
              >
                {label}
              </button>
            ))}
          </div>
          {mode === 0 ? (
            <CatchUp
              house={house}
              onPick={
                onPick &&
                ((line) => {
                  toggle(false);
                  onPick(line);
                })
              }
            />
          ) : (
            <>
              <small>
                {guide ? 'ปักเวลาขณะแชร์จอ แล้วอธิบายทีละขั้น ระบบไม่บันทึกภาพ' : 'ลองพูดว่า “ขอสิทธิ์ จากนั้นทดสอบ แล้วค่อยเปิดใช้”'}
              </small>
              {guide && media.share.value && (
                <button
                  type="button"
                  class="btn sm"
                  disabled={marking}
                  onClick={() => add(`[${clock(house.serverNow())}]`)}
                >
                  ปักเวลาขณะสาธิต
                </button>
              )}
              <VoiceDraft
                key={mode}
                media={media}
                insertLabel="เพิ่มขั้นตอนจากเสียง"
                onInsert={(part) => add(steps(part, true).join('\n') || part)}
              />
              <label>
                ขั้นตอน{tools[mode]} · หนึ่งขั้นต่อบรรทัด
                <textarea rows={4} value={text} onInput={(e) => write(e.currentTarget.value)} />
              </label>
              <div class="su-acts">
                <button
                  type="button"
                  class="btn sm"
                  disabled={!text.trim()}
                  onClick={() => write(steps(text, true).join('\n'))}
                >
                  แยกคำเชื่อม
                </button>
                <button type="button" class="btn sm" disabled={!ready} onClick={copy}>
                  คัดลอก{tools[mode]}
                </button>
              </div>
              {!ready ? (
                <small>{guide ? 'เพิ่มคำอธิบายก่อนแชร์' : 'เพิ่มอย่างน้อย 2 ขั้นตอน'}</small>
              ) : fits ? (
                guide ? (
                  <ol>
                    {lines.map((line) => (
                      <li>{line}</li>
                    ))}
                  </ol>
                ) : (
                  <Flow lines={lines} />
                )
              ) : (
                <span role="status">
                  แชทส่งได้ไม่เกิน {MAX_STEPS} ขั้นตอนและ {CHAT_TEXT_MAX} ตัวอักษร รวมป้ายและตัวคั่น ย่อข้อความหรือคัดลอกแทน
                </span>
              )}
              <small>ตรวจข้อความก่อนส่ง คนที่เข้าทีหลังอ่านย้อนหลังได้{guide ? '' : ' แผนผังจะแสดงบนไวท์บอร์ด'}</small>
              <button
                type="button"
                class="btn sm primary"
                disabled={!ready || !fits || shared || house.status.value !== 'open'}
                onClick={send}
              >
                {shared ? 'แชร์ในแชทแล้ว' : `แชร์${tools[mode]}ในแชทห้อง`}
              </button>
            </>
          )}
        </section>
      )}
    </>
  );
}
